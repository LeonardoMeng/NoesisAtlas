import { expect, it } from "vitest";
import type { EvidenceRecord } from "../src/evidence";
import { computeMastery, progressPercent } from "../src/mastery";

let count = 0;
/** One unaided correct L3 answer on a day in December, at local noon. */
function answer(day: number, changes: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id: `ev_${++count}`,
    schemaVersion: 1,
    pointId: "attention",
    layer: "L3",
    question: "?",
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

/** The status and percentage of L3 on a day in December. */
function l3(records: EvidenceRecord[], day = 10): [string, number] {
  const mastery = computeMastery("attention", records, new Date(2026, 11, day, 12));
  const layer = mastery.layers[2]!;
  return [layer.status, progressPercent(layer.checks)];
}

it("counts one quarter for each check", () => {
  expect(l3([])).toEqual(["unknown", 0]);
  expect(l3([answer(1)])).toEqual(["learning", 25]);
  expect(l3([answer(1), answer(1)])).toEqual(["learning", 50]);
  expect(l3([answer(1), answer(2)])).toEqual(["learning", 75]);
  expect(l3([answer(1), answer(1, { form: "code" })])).toEqual(["learning", 75]);
  expect(l3([answer(1), answer(2, { form: "code" })])).toEqual(["mastered", 100]);
});

it("gives nothing for wrong, partial or hinted answers", () => {
  expect(
    l3([
      answer(1, { outcome: "incorrect" }),
      answer(2, { outcome: "partial", form: "code" }),
      answer(3, { hint: "hinted", form: "compare" }),
    ]),
  ).toEqual(["learning", 0]);
});

it("does not treat old records without a form as different forms", () => {
  expect(l3([answer(1, { form: undefined }), answer(2)])).toEqual(["learning", 75]);
});

it("keeps layers and points apart", () => {
  const records = [
    answer(1),
    answer(2, { form: "code" }),
    answer(3, { pointId: "softmax", layer: "L1" }),
  ];
  const { layers, lastAt } = computeMastery("attention", records, new Date(2026, 11, 10));
  expect(layers.map((layer) => layer.status)).toEqual([
    "unknown",
    "unknown",
    "mastered",
    "unknown",
    "unknown",
    "unknown",
  ]);
  expect(lastAt).toBe(records[1]!.at);
});

it("holds a layer back until its misconception is resolved", () => {
  const wrong = answer(1, { outcome: "incorrect", misconception: "Scaling makes them sum to 1" });
  const records = [wrong, answer(2), answer(3, { form: "code" })];
  expect(l3(records)).toEqual(["learning", 75]);
  expect(computeMastery("attention", records, new Date()).misconceptions).toMatchObject([
    { id: wrong.id, layer: "L3", text: "Scaling makes them sum to 1" },
  ]);
  expect(l3([...records, answer(4, { resolves: [wrong.id] })])).toEqual(["mastered", 100]);
});

it("asks for a review after 14 days or a later wrong answer", () => {
  const mastered = [answer(1), answer(2, { form: "code" })];
  expect(l3(mastered, 15)).toEqual(["mastered", 100]);
  expect(l3(mastered, 16)).toEqual(["review", 100]);
  expect(l3([...mastered, answer(16)], 16)).toEqual(["mastered", 100]);

  const missed = [...mastered, answer(3, { outcome: "unknown" })];
  expect(l3(missed)).toEqual(["review", 100]);
  expect(l3([...missed, answer(4)])).toEqual(["mastered", 100]);
});

it("does not depend on the order of the records", () => {
  const records = [answer(1), answer(2, { form: "code" }), answer(3, { outcome: "incorrect" })];
  expect(l3(records.reverse())).toEqual(["review", 100]);
});
