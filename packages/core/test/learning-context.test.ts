import { expect, it } from "vitest";
import type { EvidenceRecord } from "../src/evidence";
import { createLearningContextTool } from "../src/learning-context";
import type { Point } from "../src/points";

const points: Point[] = [
  { id: "vectors", title: "向量" },
  { id: "attention", title: "注意力机制", prerequisites: ["vectors"] },
  { id: "rlhf", title: "RLHF" },
];

let count = 0;
/** One unaided correct answer on a day in December, at local noon. */
function answer(
  pointId: string,
  layer: EvidenceRecord["layer"],
  day: number,
  changes: Partial<EvidenceRecord> = {},
): EvidenceRecord {
  return {
    id: `ev_${++count}`,
    schemaVersion: 1,
    pointId,
    layer,
    question: "Why?",
    quotes: ["a"],
    outcome: "correct",
    reason: "",
    hint: "none",
    form: "explain",
    at: new Date(2026, 11, day, 12).toISOString(),
    sessionId: "s",
    answerEventId: `e${count}`,
    source: "chat",
    ...changes,
  };
}

const read = async (evidence: EvidenceRecord[], args: unknown = {}) =>
  createLearningContextTool({
    points,
    loadEvidence: async () => evidence,
    now: () => new Date(2026, 11, 20, 12),
  }).execute(args);

const line = (content: string, start: string) =>
  content.split("\n").find((item) => item.trimStart().startsWith(start));

const mastered = (pointId: string, layer: EvidenceRecord["layer"], day: number) => [
  answer(pointId, layer, day - 1),
  answer(pointId, layer, day, { form: "code" }),
];

it("says for each layer of a point what the evidence shows and what is missing", async () => {
  const wrong = answer("attention", "L3", 18, {
    outcome: "incorrect",
    question: "Why divide\nby √d_k?",
    misconception: "除以 √d_k 是为了让权重和为 1",
  });
  const { content } = await read(
    [
      ...mastered("vectors", "L1", 19),
      answer("attention", "L1", 19),
      ...mastered("attention", "L2", 2),
      wrong,
      answer("attention", "L3", 19, { hint: "hinted" }),
      ...mastered("attention", "L4", 19),
    ],
    { pointId: "attention" },
  );
  expect(line(content, "- L1")).toBe(
    "- L1 awareness: learning, 25%. Still needs, without hints: one more correct answer; a form of question other than explain; a correct answer on a day other than 2026-12-19",
  );
  expect(line(content, "- L2")).toContain("due for review, last correct 2026-12-02 (18 days ago)");
  expect(line(content, "- L3")).toBe(
    "- L3 mechanism: learning, 0%. Still needs, without hints: two correct answers; two different forms of question; two different days; its open misconception resolved",
  );
  expect(line(content, "- L4")).toBe("- L4 application: mastered");
  expect(line(content, "- L5")).toBe("- L5 transfer: unknown, no evidence either way");
  expect(line(content, `- ${wrong.id}`)).toBe(
    `- ${wrong.id} (L3, 2026-12-18 (2 days ago)): 除以 √d_k 是为了让权重和为 1`,
  );
  expect(content).toContain(
    "- 2026-12-18 (2 days ago): incorrect, no hint, explain. Asked: Why divide by √d_k?",
  );
  expect(line(content, "- vectors")).toContain("L1 mastered, L2 unknown");
});

it("lists what is due and weak across all points, and where to start", async () => {
  const wrong = answer("attention", "L3", 18, { outcome: "incorrect", misconception: "wrong" });
  const records = [...mastered("vectors", "L1", 2), answer("vectors", "L2", 2), wrong];
  const { content } = await read(records);
  expect(content).toContain(
    `Open misconceptions:\n- attention (注意力机制), L3 mechanism: wrong (${wrong.id}, 2026-12-18 (2 days ago))\n`,
  );
  expect(content).toContain("Due for review:\n- vectors (向量), L1 awareness: due for review");
  expect(content).toContain(
    "Weak: started, not mastered:\n- vectors (向量), L2 understanding: learning, 25%",
  );
  expect(content).toContain("No evidence yet:\n- rlhf (RLHF)");
  expect(line(content, "Start with")).toContain("attention (注意力机制), L3 mechanism: wrong");
  // As on Home: a review comes next, once the misconception is gone.
  expect(line((await read(records.slice(0, 3))).content, "Start with")).toContain("vectors (向量), L1");
});

it("does not call a learner without evidence weak", async () => {
  const { content } = await read([], { pointId: "" });
  expect(content).toContain("Due for review: none");
  expect(content).toContain("Weak: started, not mastered: none");
  expect(line(content, "Start with")).toContain("vectors (向量), L1 awareness: unknown");
  expect((await read([], { pointId: "rlhf" })).content).toContain("Last practiced: never");
});

it("keeps long lists short", async () => {
  const wrong = Array.from({ length: 12 }, () =>
    answer("rlhf", "L1", 18, { outcome: "incorrect", misconception: "wrong" }),
  );
  expect((await read(wrong)).content).toContain("- and 2 more");
});

it("rejects a point that does not exist", async () => {
  expect(await read([], { pointId: "nope" })).toMatchObject({
    isError: true,
    content: expect.stringContaining("nope"),
  });
  expect(await read([], { pointId: 3 })).toMatchObject({ isError: true });
});
