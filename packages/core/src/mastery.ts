import { EVIDENCE_LAYERS, type EvidenceRecord } from "./evidence";

/**
 * Mastery: what the evidence shows right now. This file is pure, and nothing
 * here is stored; it is computed again from all evidence. See ADR-0006.
 */

/** A mastered layer is due for review after this many days without a correct answer. */
export const REVIEW_AFTER_DAYS = 14;

export type Layer = EvidenceRecord["layer"];

/** What a layer needs to be mastered. "Correct" always means without a hint. */
export interface MasteryChecks {
  /** Two correct answers. */
  twice: boolean;
  /** Two of them to different forms of question. */
  forms: boolean;
  /** Two of them on different days. */
  days: boolean;
  /** At least one correct answer, and no open misconception. */
  clear: boolean;
}

export interface LayerMastery {
  layer: Layer;
  /**
   * unknown: no evidence. learning: some checks are missing.
   * review: every check passes, but the last answer was wrong or is too old.
   */
  status: "unknown" | "learning" | "mastered" | "review";
  checks: MasteryChecks;
}

/** A wrong belief the learner showed, until a later record resolves it. */
export interface Misconception {
  /** Id of the evidence that recorded it. */
  id: string;
  pointId: string;
  layer: Layer;
  text: string;
  at: string;
}

export interface PointMastery {
  pointId: string;
  /** L1 to L6, each on its own: a higher layer says nothing about a lower one. */
  layers: LayerMastery[];
  misconceptions: Misconception[];
  /** When the learner last answered anything about this point. */
  lastAt: string | null;
}

export function openMisconceptions(
  records: readonly EvidenceRecord[],
): Misconception[] {
  const resolved = new Set(records.flatMap((record) => record.resolves ?? []));
  return records.flatMap(({ id, pointId, layer, misconception, at }) =>
    misconception !== undefined && !resolved.has(id)
      ? [{ id, pointId, layer, text: misconception, at }]
      : [],
  );
}

export function computeMastery(
  pointId: string,
  evidence: readonly EvidenceRecord[],
  now: Date,
): PointMastery {
  const records = evidence
    .filter((record) => record.pointId === pointId)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const misconceptions = openMisconceptions(records);
  return {
    pointId,
    layers: EVIDENCE_LAYERS.map((layer) =>
      layerMastery(
        layer,
        records.filter((record) => record.layer === layer),
        misconceptions.some((misconception) => misconception.layer === layer),
        now,
      ),
    ),
    misconceptions,
    lastAt: records.at(-1)?.at ?? null,
  };
}

/** `records` are the layer's evidence, oldest first. */
function layerMastery(
  layer: Layer,
  records: readonly EvidenceRecord[],
  hasMisconception: boolean,
  now: Date,
): LayerMastery {
  const correct = records.filter(isUnaidedCorrect);
  const forms = new Set(correct.flatMap((record) => record.form ?? []));
  const days = new Set(correct.map((record) => dayNumber(new Date(record.at))));
  const checks: MasteryChecks = {
    twice: correct.length >= 2,
    forms: forms.size >= 2,
    days: days.size >= 2,
    clear: correct.length >= 1 && !hasMisconception,
  };

  const last = correct.at(-1);
  if (records.length === 0) {
    return { layer, status: "unknown", checks };
  }
  if (!last || !Object.values(checks).every(Boolean)) {
    return { layer, status: "learning", checks };
  }
  const missedSince = records
    .slice(records.lastIndexOf(last) + 1)
    .some(({ outcome }) => outcome === "incorrect" || outcome === "unknown");
  const due = daysBetween(new Date(last.at), now) >= REVIEW_AFTER_DAYS;
  return { layer, status: missedSince || due ? "review" : "mastered", checks };
}

/** Share of the checks that pass, from 0 to 100. */
export function progressPercent(checks: MasteryChecks): number {
  const values = Object.values(checks);
  return Math.round((values.filter(Boolean).length / values.length) * 100);
}

/** Calendar days in the local time zone, so "yesterday" means what people mean. */
export function daysBetween(from: Date, to: Date): number {
  return dayNumber(to) - dayNumber(from);
}

function dayNumber(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000;
}

/** The only kind of answer that counts towards mastery. */
export function isUnaidedCorrect({ outcome, hint }: EvidenceRecord): boolean {
  return outcome === "correct" && hint === "none";
}
