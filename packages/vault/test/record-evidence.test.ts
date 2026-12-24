import { describe, expect, it } from "vitest";
import {
  createRecordEvidenceTool,
  EvidenceLog,
  loadAllEvidence,
  loadEvidenceHistory,
  loadPoints,
  openMisconceptions,
  retractEvidence,
  runTurn,
  Session,
  ToolRegistry,
  type ModelEvent,
  type ModelProvider,
  type Vault,
} from "@noesis/core";
import { MemoryVault } from "../src/index";

const points = [
  { id: "qkv", title: "Query, Key and Value" },
  { id: "softmax", title: "Softmax" },
];

const args = {
  pointId: "qkv",
  layer: "L2",
  question: "Q、K、V 分别来自哪个词？",
  quotes: ["它的Q和小猫的K"],
  outcome: "correct",
  reason: "老师判断：方向正确",
  hint: "hinted",
  hintNote: "问了谁在找信息",
  form: "explain",
};

function setup(vault: Vault = new MemoryVault()) {
  let event = 0;
  let evidence = 0;
  const session = new Session({
    id: "session-1",
    now: () => `2026-12-24T00:00:0${event}.000Z`,
    nextId: () => `event-${++event}`,
  });
  const evidenceLog = new EvidenceLog(vault, "mac");
  const tool = createRecordEvidenceTool({
    session,
    evidenceLog,
    points,
    loadEvidence: () => loadAllEvidence(vault),
    nextId: () => `ev_${++evidence}`,
  });
  const say = (content: string) =>
    session.append({ type: "user_message", content });
  return { session, evidenceLog, tool, say };
}

describe("record_evidence", () => {
  it("fills in the facts from the learner's message and appends", async () => {
    const vault = new MemoryVault();
    const { evidenceLog, tool, say } = setup(vault);
    const answer = say("所以是它的Q和小猫的K");

    expect(await tool.execute(args)).toEqual({ content: "recorded: ev_1" });

    const expected = {
      ...args,
      id: "ev_1",
      schemaVersion: 1,
      at: answer.at,
      sessionId: "session-1",
      answerEventId: answer.id,
      source: "chat",
    };
    expect(await evidenceLog.load()).toEqual([expected]);
    // A new log on the same vault sees it, as after a restart.
    expect(await new EvidenceLog(vault, "mac").load()).toEqual([expected]);
  });

  it("rejects unknown points and quotes from an older message", async () => {
    const { evidenceLog, tool, say } = setup();
    expect(await tool.execute(args)).toMatchObject({ isError: true });

    say("所以是它的Q和小猫的K");
    expect(await tool.execute({ ...args, pointId: "nope" })).toMatchObject({
      isError: true,
      content: expect.stringContaining("nope"),
    });

    say("下一题吧");
    expect(await tool.execute(args)).toMatchObject({
      isError: true,
      content: expect.stringContaining("quote not found"),
    });
    expect(await evidenceLog.load()).toEqual([]);
  });

  it("records one answer once per point, and not again when resent", async () => {
    const { evidenceLog, tool, say } = setup();
    say("所以是它的Q和小猫的K");
    await tool.execute(args);
    await tool.execute({ ...args, pointId: "softmax" });
    expect(await tool.execute({ ...args, question: "换个说法" })).toEqual({
      content: "already recorded: ev_1",
    });

    say("所以是它的Q和小猫的K\n");
    expect(await tool.execute(args)).toEqual({
      content: "already recorded: ev_1",
    });
    expect(await evidenceLog.load()).toHaveLength(2);
  });

  it("keeps the same words given to a different question", async () => {
    const { evidenceLog, tool, say } = setup();
    const unknown = { ...args, quotes: ["不知道"], outcome: "unknown" };
    say("不知道");
    await tool.execute(unknown);
    say("不知道");
    await tool.execute({ ...unknown, question: "为什么要除以 √d_k？" });
    expect(await evidenceLog.load()).toHaveLength(2);
  });

  it("resolves a misconception only with an unaided correct answer", async () => {
    const vault = new MemoryVault();
    const { evidenceLog, tool, say } = setup(vault);
    say("所以是它的Q和小猫的K");
    await tool.execute({ ...args, outcome: "incorrect", misconception: "Q 和 K 来自同一个词" });

    say("它的Q和小猫的K，来自两个词");
    const fixed = { ...args, resolves: ["ev_1"] };
    expect(await tool.execute(fixed)).toMatchObject({ isError: true });
    const { hintNote: _hintNote, ...unaided } = { ...fixed, hint: "none" };
    expect(await tool.execute({ ...unaided, pointId: "softmax" })).toMatchObject({
      isError: true,
      content: expect.stringContaining("ev_1"),
    });
    expect(await tool.execute(unaided)).toEqual({ content: "recorded: ev_2" });
    expect(openMisconceptions(await evidenceLog.load())).toEqual([]);
  });

  it("asks for the form of the question", async () => {
    const { tool, say } = setup();
    say("所以是它的Q和小猫的K");
    const { form: _form, ...rest } = args;
    expect(await tool.execute(rest)).toMatchObject({
      isError: true,
      content: expect.stringContaining('"form"'),
    });
  });

  it("lets the model correct a rejected call within one turn", async () => {
    const { session, evidenceLog, tool } = setup();
    const call = (id: string, input: unknown): ModelEvent => ({
      type: "tool_call_complete",
      call: { id, name: "record_evidence", arguments: input },
    });
    const steps: ModelEvent[][] = [
      [call("c1", { ...args, quotes: ["Q 来自它"] }), { type: "completed" }],
      [call("c2", args), { type: "completed" }],
      [{ type: "text_delta", text: "对" }, { type: "completed" }],
    ];
    const model: ModelProvider = {
      async *stream() {
        yield* steps.shift() ?? [];
      },
    };
    const tools = new ToolRegistry();
    tools.register(tool);

    const results: boolean[] = [];
    for await (const event of runTurn({
      model,
      session,
      tools,
      userInput: "所以是它的Q和小猫的K",
      instructions: "",
    })) {
      if (event.type === "tool_call_completed") results.push(event.isError);
    }

    expect(results).toEqual([true, false]);
    expect(await evidenceLog.load()).toHaveLength(1);
  });

  it("does not claim success when the write fails", async () => {
    const vault = new MemoryVault();
    vault.write = async () => {
      throw new Error("disk full");
    };
    const { tool, say } = setup(vault);
    say("所以是它的Q和小猫的K");
    await expect(tool.execute(args)).rejects.toThrow("disk full");
  });
});

describe("EvidenceLog", () => {
  it("rejects unsafe device ids and reports corrupt lines", async () => {
    const vault = new MemoryVault();
    expect(() => new EvidenceLog(vault, "../x")).toThrow("Invalid device id");

    const log = new EvidenceLog(vault, "mac");
    await vault.write(log.path, new TextEncoder().encode('{"id":"ev_1"}\n'));
    await expect(log.load()).rejects.toThrow("evidence.jsonl:1");
  });
});

describe("retractEvidence", () => {
  async function recorded() {
    const vault = new MemoryVault();
    const { evidenceLog, tool, say } = setup(vault);
    say("所以是它的Q和小猫的K");
    await tool.execute(args);
    return { vault, evidenceLog, tool };
  }
  const text = async (vault: Vault, path: string) =>
    new TextDecoder().decode((await vault.read(path))?.bytes);

  it("appends and leaves the record as it was", async () => {
    const { vault, evidenceLog } = await recorded();
    const before = await text(vault, evidenceLog.path);

    const made = await retractEvidence(vault, evidenceLog, {
      target: "ev_1",
      scope: "record",
      note: " 说反了 ",
    });
    expect(made.note).toBe("说反了");
    expect(await text(vault, evidenceLog.path)).toBe(`${before}${JSON.stringify(made)}\n`);
    expect(await loadAllEvidence(vault)).toEqual([]);

    await retractEvidence(vault, evidenceLog, { target: made.id, scope: "record" });
    expect(await loadAllEvidence(vault)).toHaveLength(1);
  });

  it("retracts what another device recorded, and refuses to do it twice", async () => {
    const { vault, evidenceLog } = await recorded();
    const phone = new EvidenceLog(vault, "phone");
    const retract = () => retractEvidence(vault, phone, { target: "ev_1", scope: "record" });
    await retract();
    await expect(retract()).rejects.toThrow("already retracted");
    expect((await evidenceLog.loadHistory()).retractions).toEqual([]);
    expect((await loadEvidenceHistory(vault)).retractions).toHaveLength(1);
  });

  it("does not record a retracted answer again", async () => {
    const { vault, evidenceLog, tool } = await recorded();
    await retractEvidence(vault, evidenceLog, { target: "ev_1", scope: "record" });
    expect(await tool.execute(args)).toEqual({ content: "already recorded: ev_1" });
  });

  it("keeps both entries when two are appended at once", async () => {
    const { vault, evidenceLog } = await recorded();
    const [record] = await evidenceLog.load();
    await Promise.all([
      evidenceLog.append({ ...record!, id: "ev_2" }),
      retractEvidence(vault, evidenceLog, { target: "ev_1", scope: "record" }),
    ]);
    expect((await loadAllEvidence(vault)).map(({ id }) => id)).toEqual(["ev_2"]);
  });
});

describe("loadPoints", () => {
  it("reads points and rejects an id that differs from the file name", async () => {
    const vault = new MemoryVault();
    const write = (name: string, value: unknown) =>
      vault.write(
        `.noesis/points/${name}.json`,
        new TextEncoder().encode(JSON.stringify(value)),
      );

    expect(await loadPoints(vault)).toEqual([]);
    await write("qkv", { id: "qkv", title: "QKV", statement: "ignored" });
    expect(await loadPoints(vault)).toEqual([{ id: "qkv", title: "QKV" }]);
    await write("bad", { id: "other", title: "Bad" });
    await expect(loadPoints(vault)).rejects.toThrow("bad.json");
  });
});
