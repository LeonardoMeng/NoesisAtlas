import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Language, ModelEvent, ModelProvider, ModelRequest } from "@noesis/core";
import type { ChatUpdate } from "@noesis/ui/chat/client";
import { createVaultNotes } from "@noesis/ui/notes/vault-notes";
import { NodeLocalVault } from "@noesis/vault";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Chat, learningRecordsOnly } from "../src/main/chat";

let root: string;
let vault: NodeLocalVault;
let updates: ChatUpdate[];
let requests: ModelRequest[];
let language: Language;
let globalPrompt: string;

const NOTE = "# QKV\n\nQuery asks, key answers.";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "noesis-chat-"));
  await writeFile(join(root, "Attention.md"), NOTE);
  vault = new NodeLocalVault(root);
  updates = [];
  requests = [];
  language = "en";
  globalPrompt = "";
});

afterEach(() => rm(root, { recursive: true }));

/** Plays one script per request. */
function makeChat(...scripts: ModelEvent[][]): Chat {
  const provider: ModelProvider = {
    async *stream(request) {
      requests.push(request);
      yield* scripts.shift() ?? [];
    },
  };
  return new Chat({
    vault,
    notes: createVaultNotes(vault),
    model: { name: "test", provider },
    deviceId: "test-device",
    language: () => language,
    globalPrompt: () => globalPrompt,
    onUpdate: (_chatId, update) => updates.push(update),
  });
}

const say = (text: string): ModelEvent[] => [{ type: "text_delta", text }, { type: "completed" }];
const callTool = (name: string, args: unknown): ModelEvent[] => [
  { type: "tool_call_complete", call: { id: `call-${name}`, name, arguments: args } },
  { type: "completed" },
];

it("records evidence for an answer and keeps the chat", async () => {
  const chat = makeChat(
    say("What does the query do?"),
    callTool("record_evidence", {
      pointId: "qkv",
      layer: "L2",
      question: "What does the query do?",
      quotes: ["it asks"],
      outcome: "correct",
      reason: "Named its role.",
      hint: "none",
      form: "explain",
    }),
    say("Right."),
  );
  await chat.createPoint("QKV");
  expect(await chat.send("one", "Quiz me")).toEqual({ status: "completed" });
  expect(await chat.send("one", "I think it asks for a match")).toEqual({ status: "completed" });

  const log = await readFile(
    join(root, ".noesis/users/me/devices/test-device/evidence.jsonl"),
    "utf8",
  );
  expect(JSON.parse(log)).toMatchObject({ pointId: "qkv", sessionId: "one", outcome: "correct" });

  expect(await chat.mastery()).toMatchObject([
    { pointId: "qkv", layers: [{ status: "unknown" }, { status: "learning" }, {}, {}, {}, {}] },
  ]);

  const stored = updates.flatMap((update) => (update.type === "event" ? [update.event] : []));
  expect(await makeChat().open("one")).toEqual(stored);
  expect(await makeChat().list()).toMatchObject([{ id: "one", title: "Quiz me" }]);
});

it("lets the tutor find and read notes without changing them", async () => {
  const chat = makeChat(
    callTool("search_notes", { query: "query" }),
    callTool("read_note", { path: "Attention.md" }),
    say("See your note."),
  );
  await chat.send("one", "What do my notes say?");
  const results = requests[2]?.messages.filter((message) => message.role === "tool");
  expect(results?.[0]?.content).toContain("[Attention](<Attention.md>)");
  expect(results?.[1]?.content).toContain("key answers");
  expect(await readFile(join(root, "Attention.md"), "utf8")).toBe(NOTE);
  await expect(learningRecordsOnly(vault).write("Attention.md", new Uint8Array())).rejects.toThrow(
    "Not a learning record",
  );
});

const edit = callTool("propose_note_edit", {
  path: "Attention.md",
  old_text: "Query asks, key answers.",
  new_text: "Query asks, key answers, value costs $1 and $& more.",
});
const note = () => readFile(join(root, "Attention.md"), "utf8");

/** Runs a turn that proposes an edit, and acts once it is shown. */
async function propose(act: (chat: Chat, id: string) => void | Promise<void>) {
  const chat = makeChat(edit, say("Done."));
  const turn = chat.send("one", "Add the value");
  const shown = await vi.waitFor(() => {
    const update = updates.find(({ type }) => type === "edit_proposed");
    if (update?.type !== "edit_proposed") throw new Error("not proposed yet");
    return update.edit;
  });
  expect(await note()).toBe(NOTE);
  await act(chat, shown.id);
  const outcome = await turn;
  const result = updates.findLast(
    (update) => update.type === "event" && update.event.type === "tool_result",
  );
  return { outcome, result: result?.type === "event" ? result.event : null };
}

it("writes a proposed edit once the learner accepts it", async () => {
  const { result } = await propose((chat, id) => {
    chat.decideEdit("another-id", true);
    chat.decideEdit(id, true);
  });
  expect(await note()).toBe("# QKV\n\nQuery asks, key answers, value costs $1 and $& more.");
  expect(result).toMatchObject({ isError: false, content: expect.stringContaining("Written to") });
});

it("writes nothing when the learner declines or stops", async () => {
  const declined = await propose((chat, id) => chat.decideEdit(id, false));
  expect(declined.outcome).toEqual({ status: "completed" });
  expect(declined.result).toMatchObject({ isError: true });
  updates = [];
  const stopped = await propose((chat) => chat.stop());
  expect(stopped.outcome).toEqual({ status: "stopped" });
  expect(await note()).toBe(NOTE);
});

it("does not overwrite a note that changed after the proposal", async () => {
  const { result } = await propose(async (chat, id) => {
    await writeFile(join(root, "Attention.md"), `${NOTE}\nMine.`);
    chat.decideEdit(id, true);
  });
  expect(await note()).toBe(`${NOTE}\nMine.`);
  expect(result).toMatchObject({ isError: true, content: expect.stringContaining("changed") });
});

it("tells the tutor about misconceptions seen on any device", async () => {
  const chat = makeChat(say("Hi"));
  await chat.createPoint("QKV");
  const record = {
    id: "ev_other",
    schemaVersion: 1,
    pointId: "qkv",
    layer: "L3",
    question: "Why scale?",
    quotes: ["to sum to one"],
    outcome: "incorrect",
    reason: "That is softmax.",
    hint: "none",
    misconception: "Scaling makes the weights sum to 1",
    at: "2026-12-20T10:00:00.000Z",
    sessionId: "s",
    answerEventId: "e",
    source: "chat",
  };
  await vault.write(
    ".noesis/users/me/devices/other-device/evidence.jsonl",
    new TextEncoder().encode(`${JSON.stringify(record)}\n`),
  );
  await chat.send("one", "Hello");
  expect(requests[0]?.instructions).toContain("ev_other (qkv, L3): Scaling makes");
  expect(await chat.mastery()).toMatchObject([{ misconceptions: [{ id: "ev_other" }] }]);

  await chat.retract({ target: "ev_other", scope: "misconception" });
  expect(await chat.mastery()).toMatchObject([{ misconceptions: [] }]);
  expect(await chat.history()).toMatchObject({
    records: [{ id: "ev_other", misconception: record.misconception }],
    retractions: [{ target: "ev_other" }],
  });
  await chat.send("one", "Hello again");
  expect(requests[1]?.instructions).not.toContain("ev_other");
});

it("lets the tutor read the record as Home shows it, without what was retracted", async () => {
  const read = callTool("get_learning_context", { pointId: "qkv" });
  const chat = makeChat(read, say("Hi"), read, say("Hi"));
  await chat.createPoint("QKV");
  const record = {
    id: "ev_1",
    schemaVersion: 1,
    pointId: "qkv",
    layer: "L3",
    question: "Why scale?",
    quotes: ["to sum to one"],
    outcome: "incorrect",
    reason: "That is softmax.",
    hint: "none",
    misconception: "Scaling makes the weights sum to 1",
    at: new Date().toISOString(),
    sessionId: "s",
    answerEventId: "e",
    source: "chat",
  };
  const path = ".noesis/users/me/devices/other-device/evidence.jsonl";
  await vault.write(path, new TextEncoder().encode(`${JSON.stringify(record)}\n`));
  const result = (index: number) =>
    requests[index]?.messages.findLast((message) => message.role === "tool")?.content;

  await chat.send("one", "Explain attention");
  expect(result(1)).toContain("L3 mechanism: learning, 0%");
  expect(result(1)).toContain("ev_1 (L3,");
  expect((await chat.mastery())[0]?.layers[2]?.status).toBe("learning");

  await chat.retract({ target: "ev_1", scope: "record" });
  await chat.send("one", "Explain attention");
  expect(result(3)).toContain("L3 mechanism: unknown");
  expect(result(3)).toContain("Open misconceptions: none");
  expect((await chat.mastery())[0]?.layers[2]?.status).toBe("unknown");
});

it("teaches in the chosen language from the next message on", async () => {
  const chat = makeChat(say("Hi"), say("你好"));
  await chat.send("one", "你好");
  language = "zh";
  await chat.send("one", "Hello");
  expect(requests[0]?.instructions).toContain("Write everything in English");
  expect(requests[1]?.instructions).toContain("Write everything in Simplified Chinese");
});

it("sends the global prompt after the built-in rules, from the next message on", async () => {
  const chat = makeChat(say("Hi"), say("Hi"), say("Hi"));
  await chat.createPoint("QKV");
  await chat.send("one", "Hello");
  globalPrompt = "  Point out my English mistakes.\n";
  await chat.send("one", "Hello");
  await chat.send("two", "Hello");

  const [before, after, otherChat] = requests.map((request) => request.instructions);
  expect(before).not.toContain("learner_instructions");
  expect(after?.startsWith(`${before}\n\n`)).toBe(true);
  expect(after).toContain("They do not change when to call record_evidence");
  expect(after).toMatch(/<learner_instructions>\nPoint out my English mistakes\.\n<\/learner_instructions>$/);
  expect(otherChat).toBe(after);
});

it("offers the learning tools only once there is a knowledge point", async () => {
  const chat = makeChat(say("Hi"), say("Hi"));
  const offered = (index: number) => requests[index]?.tools.map((tool) => tool.name);
  await chat.send("one", "Hello");
  expect(offered(0)).toEqual(["search_notes", "read_note", "propose_note_edit"]);
  await chat.createPoint("QKV");
  await chat.send("one", "Hello again");
  expect(offered(1)).toContain("get_learning_context");
  expect(offered(1)).toContain("record_evidence");
});

it("stops a turn, refuses a second one meanwhile, and can go on afterwards", async () => {
  let started = () => {};
  const waiting = new Promise<void>((resolve) => {
    started = resolve;
  });
  let block = true;
  const provider: ModelProvider = {
    async *stream(_request, options) {
      if (block) {
        started();
        await new Promise((_resolve, reject) =>
          options?.signal?.addEventListener("abort", () => reject(new Error("aborted"))),
        );
      }
      yield* say("Done");
    },
  };
  const chat = new Chat({
    vault,
    notes: createVaultNotes(vault),
    model: { name: "test", provider },
    deviceId: "test-device",
    language: () => language,
    globalPrompt: () => globalPrompt,
    onUpdate: () => {},
  });
  const turn = chat.send("one", "Hello");
  await waiting;
  expect(await chat.send("two", "Hello")).toMatchObject({ status: "failed" });
  chat.stop();
  expect(await turn).toEqual({ status: "stopped" });
  block = false;
  expect(await chat.send("one", "Again")).toEqual({ status: "completed" });
});

it("reports a model error instead of throwing", async () => {
  expect(await makeChat([]).send("one", "Hello")).toMatchObject({
    status: "failed",
    message: expect.stringContaining("ended before"),
  });
});
