import type { CoreEvent } from "./core-event";
import { buildModelRequest } from "./context";
import type { ModelProvider, ToolCall } from "./model";
import type {
  Session,
  SessionEvent,
  SessionEventDraft,
} from "./session";
import type { ToolRegistry, ToolResult } from "./tools";

export const DEFAULT_MAX_STEPS = 8;

export interface RunTurnInput {
  model: ModelProvider;
  session: Session;
  userInput: string;
  instructions: string;
  tools?: ToolRegistry;
  maxSteps?: number;
  signal?: AbortSignal;
  /** Observer for persistence (e.g. append the event to a SessionLog). */
  onSessionEvent?: (event: SessionEvent) => void | Promise<void>;
}

/**
 * Run one user turn: sample the model, execute any tool calls it requests,
 * feed the results back, and sample again. The turn ends when a sampling
 * finishes without tool calls, or fails when maxSteps is exceeded.
 *
 * The CLI never calls ModelProvider or a tool directly.
 */
export async function* runTurn({
  model,
  session,
  userInput,
  instructions,
  tools,
  maxSteps = DEFAULT_MAX_STEPS,
  signal,
  onSessionEvent,
}: RunTurnInput): AsyncIterable<CoreEvent> {
  if (!Number.isInteger(maxSteps) || maxSteps < 1) {
    throw new Error(`maxSteps must be a positive integer, got ${maxSteps}`);
  }

  throwIfAborted(signal);
  const appendEvent = async (draft: SessionEventDraft): Promise<void> => {
    const event = session.append(draft);
    await onSessionEvent?.(event);
  };

  // The app may have closed during a tool call.
  for (const call of unansweredCalls(session.events)) {
    await appendEvent({
      type: "tool_result",
      toolCallId: call.id,
      toolName: call.name,
      content: "Interrupted: the app closed before this finished",
      isError: true,
    });
  }

  await appendEvent({ type: "user_message", content: userInput });
  yield { type: "turn_started" };

  for (let step = 0; step < maxSteps; step++) {
    throwIfAborted(signal);

    const modelRequest = buildModelRequest({
      instructions,
      session,
      tools: tools?.specs() ?? [],
    });

    let samplingCompleted = false;
    let assistantText = "";
    const toolCalls: ToolCall[] = [];

    for await (const event of model.stream(modelRequest, { signal })) {
      if (event.type === "text_delta") {
        assistantText += event.text;
        yield { type: "assistant_text_delta", text: event.text };
        continue;
      }

      if (event.type === "tool_call_complete") {
        toolCalls.push(event.call);
        continue;
      }

      if (event.type === "completed") {
        samplingCompleted = true;
        break;
      }
    }

    if (!samplingCompleted) {
      throw new Error("Model stream ended before 'completed'");
    }
    throwIfAborted(signal);

    await appendEvent(
      toolCalls.length > 0
        ? {
            type: "assistant_message",
            content: assistantText,
            toolCalls,
          }
        : { type: "assistant_message", content: assistantText },
    );

    if (toolCalls.length === 0) {
      yield { type: "turn_completed" };
      return;
    }

    // Every stored call needs a stored result, or the provider rejects the
    // history from then on. So an abort skips the tools but not their results.
    for (const call of toolCalls) {
      yield {
        type: "tool_call_started",
        callId: call.id,
        name: call.name,
        arguments: call.arguments,
      };

      const result = signal?.aborted
        ? { content: "Not run: the user stopped the turn", isError: true }
        : await executeTool(tools, call);
      await appendEvent({
        type: "tool_result",
        toolCallId: call.id,
        toolName: call.name,
        content: result.content,
        isError: result.isError ?? false,
      });

      yield {
        type: "tool_call_completed",
        callId: call.id,
        name: call.name,
        content: result.content,
        isError: result.isError ?? false,
      };
    }
  }

  throwIfAborted(signal);
  throw new Error(`Turn exceeded maxSteps (${maxSteps})`);
}

function unansweredCalls(events: readonly SessionEvent[]): ToolCall[] {
  const answered = new Set(
    events.flatMap((event) => (event.type === "tool_result" ? [event.toolCallId] : [])),
  );
  return events
    .flatMap((event) => (event.type === "assistant_message" ? (event.toolCalls ?? []) : []))
    .filter((call) => !answered.has(call.id));
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    const error = new Error("Turn aborted");
    error.name = "AbortError";
    throw error;
  }
}

async function executeTool(
  tools: ToolRegistry | undefined,
  call: ToolCall,
): Promise<ToolResult> {
  const tool = tools?.get(call.name);
  if (!tool) {
    return { content: `Tool not found: ${call.name}`, isError: true };
  }

  try {
    return await tool.execute(call.arguments);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { content: `Tool "${call.name}" failed: ${message}`, isError: true };
  }
}
