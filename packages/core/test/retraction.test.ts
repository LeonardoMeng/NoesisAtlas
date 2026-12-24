import { expect, it } from "vitest";
import type { EvidenceRecord } from "../src/evidence";
import { openMisconceptions } from "../src/mastery";
import {
  activeRetractions,
  effectiveEvidence,
  findRetractError,
  isRetraction,
  type Retraction,
} from "../src/retraction";

const wrong: EvidenceRecord = {
  id: "ev_1",
  schemaVersion: 1,
  pointId: "attention",
  layer: "L3",
  question: "Why scale?",
  quotes: ["to sum to 1"],
  outcome: "incorrect",
  reason: "That is softmax.",
  hint: "none",
  form: "explain",
  misconception: "Scaling makes the weights sum to 1",
  at: "2026-12-01T10:00:00.000Z",
  sessionId: "s",
  answerEventId: "e1",
  source: "chat",
};
const { misconception: _misconception, ...plain } = wrong;
const fixed: EvidenceRecord = { ...plain, id: "ev_2", outcome: "correct", resolves: ["ev_1"] };

function retraction(
  id: string,
  target: string,
  scope: Retraction["scope"] = "record",
): Retraction {
  return { type: "retraction", schemaVersion: 1, id, at: "2026-12-02T10:00:00.000Z", target, scope };
}

it("drops a retracted record, or only its misconception", () => {
  const records = [wrong];
  expect(effectiveEvidence({ records, retractions: [retraction("r1", "ev_1")] })).toEqual([]);
  expect(
    effectiveEvidence({ records, retractions: [retraction("r1", "ev_1", "misconception")] }),
  ).toEqual([plain]);
});

it("restores what was retracted, as often as the learner changes their mind", () => {
  const retractions = [retraction("r1", "ev_1"), retraction("r2", "r1")];
  expect(effectiveEvidence({ records: [wrong], retractions })).toEqual([wrong]);
  // Files of other devices can come in any order.
  retractions.unshift(retraction("r3", "r2"));
  expect(effectiveEvidence({ records: [wrong], retractions })).toEqual([]);
});

it("opens a misconception again when the answer that resolved it is retracted", () => {
  const records = [wrong, fixed];
  expect(openMisconceptions(effectiveEvidence({ records, retractions: [] }))).toEqual([]);
  expect(
    openMisconceptions(effectiveEvidence({ records, retractions: [retraction("r1", "ev_2")] })),
  ).toMatchObject([{ id: "ev_1" }]);
});

it("ends on damaged data in which two retractions target each other", () => {
  expect(() =>
    activeRetractions([retraction("r1", "r2"), retraction("r2", "r1")]),
  ).not.toThrow();
});

it("says why something cannot be retracted", () => {
  const history = { records: [wrong, fixed], retractions: [retraction("r1", "ev_1")] };
  expect(findRetractError({ target: "ev_2", scope: "record" }, history)).toBeUndefined();
  expect(findRetractError({ target: "r1", scope: "record" }, history)).toBeUndefined();
  expect(findRetractError({ target: "ev_1", scope: "record" }, history)).toContain("already");
  expect(findRetractError({ target: "ev_2", scope: "misconception" }, history)).toContain(
    "no misconception",
  );
  expect(findRetractError({ target: "r1", scope: "misconception" }, history)).toContain("whole");
  expect(findRetractError({ target: "nope", scope: "record" }, history)).toContain("nope");
});

it("recognizes a stored retraction", () => {
  expect(isRetraction(retraction("r1", "ev_1"))).toBe(true);
  expect(isRetraction({ ...retraction("r1", "ev_1"), scope: "layer" })).toBe(false);
  expect(isRetraction({ ...retraction("r1", "ev_1"), note: 1 })).toBe(false);
  expect(isRetraction(wrong)).toBe(false);
});
