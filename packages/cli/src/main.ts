import { resolve } from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline";
import {
  buildInstructions,
  createLearningContextTool,
  createRecordEvidenceTool,
  EvidenceLog,
  loadAllEvidence,
  loadPoints,
  openMisconceptions,
  runTurn,
  SessionLog,
  ToolRegistry,
  type ModelProvider,
} from "@noesis/core";
import { ResponsesApiError, ResponsesApiProvider } from "@noesis/llm";
import { NodeLocalVault } from "@noesis/vault";
import { ScriptedModelProvider } from "./model";
import { echoTool } from "./tools";

function createModel(): ModelProvider {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    console.error(
      "OPENAI_API_KEY is not set; using ScriptedModelProvider (no live model calls).",
    );
    return new ScriptedModelProvider();
  }

  const model = process.env.NOESIS_MODEL ?? "gpt-4.1-mini";
  console.error(`Using ResponsesApiProvider (model: ${model}).`);
  return new ResponsesApiProvider({
    apiKey,
    model,
    baseUrl: process.env.NOESIS_BASE_URL ?? process.env.OPENAI_BASE_URL,
  });
}

function isCancelled(error: unknown): boolean {
  return (
    (error instanceof Error && error.name === "AbortError") ||
    (error instanceof ResponsesApiError && error.kind === "aborted")
  );
}

async function main(): Promise<void> {
  const model = createModel();
  const tools = new ToolRegistry();
  tools.register(echoTool);

  const invocationDir = process.env.INIT_CWD ?? process.cwd();
  const vaultRoot = resolve(
    invocationDir,
    process.env.NOESIS_VAULT ?? ".noesis-vault",
  );
  const vault = new NodeLocalVault(vaultRoot);
  const sessionLog = new SessionLog(vault);
  const sessionId = process.env.NOESIS_SESSION ?? "default";
  const session = await sessionLog.load(sessionId);

  const evidenceLog = new EvidenceLog(
    vault,
    process.env.NOESIS_DEVICE ?? "default",
  );
  const points = await loadPoints(vault);
  // Evidence must refer to a point, so without points these tools have nothing to work on.
  if (points.length > 0) {
    tools.register(
      createLearningContextTool({ points, loadEvidence: () => loadAllEvidence(vault) }),
    );
    tools.register(
      createRecordEvidenceTool({
        session,
        evidenceLog,
        points,
        loadEvidence: () => loadAllEvidence(vault),
      }),
    );
  }
  const instructions = buildInstructions(
    points,
    openMisconceptions(await loadAllEvidence(vault)),
  );

  const readline = createInterface({ input: stdin, output: stdout });
  const lines = readline[Symbol.asyncIterator]();

  stdout.write("NoesisAtlas REPL — type /exit to quit, Ctrl+D to end.\n");
  stdout.write(
    `Vault: ${vaultRoot}\nSession: ${sessionId} (${session.events.length} events loaded)\n`,
  );
  stdout.write(
    points.length > 0
      ? `Points: ${points.length}\nEvidence: ${evidenceLog.path}\n`
      : "Points: none, so get_learning_context and record_evidence are off (add .noesis/points/<id>.json)\n",
  );

  try {
    while (true) {
      stdout.write("You: ");
      const next = await lines.next();
      if (next.done) {
        stdout.write("\n");
        break;
      }

      const userInput = next.value.trim();
      if (userInput === "") {
        continue;
      }
      if (userInput === "/exit" || userInput === "/quit") {
        break;
      }

      const abortController = new AbortController();
      const onSigint = () => abortController.abort();
      process.once("SIGINT", onSigint);

      let needsAssistantLabel = true;

      try {
        for await (const event of runTurn({
          model,
          session,
          userInput,
          instructions,
          tools,
          signal: abortController.signal,
          onSessionEvent: (event) =>
            sessionLog.append(session.id, event),
        })) {
          switch (event.type) {
            case "turn_started":
              break;
            case "assistant_text_delta":
              if (needsAssistantLabel) {
                stdout.write("NoesisAtlas: ");
                needsAssistantLabel = false;
              }
              stdout.write(event.text);
              break;
            case "tool_call_started":
              if (!needsAssistantLabel) {
                stdout.write("\n");
              }
              stdout.write(
                `[tool call] ${event.name} ${JSON.stringify(event.arguments)}\n`,
              );
              needsAssistantLabel = true;
              break;
            case "tool_call_completed":
              stdout.write(
                `[tool result] ${event.content}${event.isError ? " (error)" : ""}\n`,
              );
              needsAssistantLabel = true;
              break;
            case "turn_completed":
              stdout.write("\n");
              break;
          }
        }
      } catch (error) {
        if (isCancelled(error)) {
          stdout.write("\n(cancelled)\n");
        } else {
          const message =
            error instanceof Error ? error.message : String(error);
          console.error(`\nError: ${message}`);
        }
      } finally {
        process.off("SIGINT", onSigint);
      }
    }
  } finally {
    readline.close();
  }
}

main().catch((error: unknown) => {
  if (isCancelled(error)) {
    console.error("\nCancelled.");
    process.exitCode = 130;
    return;
  }

  console.error(error);
  process.exitCode = 1;
});
