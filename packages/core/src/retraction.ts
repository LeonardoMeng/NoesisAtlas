import type { EvidenceRecord } from "./evidence";

/**
 * Retraction: the learner says the teacher recorded something wrong. It is
 * appended after the evidence, which itself never changes. See ADR-0003.
 */

export const RETRACTION_SCOPES = ["record", "misconception"] as const;
export type RetractionScope = (typeof RETRACTION_SCOPES)[number];

/** One line of evidence.jsonl, next to the evidence it is about. */
export interface Retraction {
  type: "retraction";
  schemaVersion: 1;
  id: string;
  at: string;
  /** Id of an evidence record, or of a retraction to take back. */
  target: string;
  /** The whole target, or only the misconception an evidence record names. */
  scope: RetractionScope;
  /** What was wrong, in the learner's words. */
  note?: string;
}

/** Everything in the evidence files, including what no longer counts. */
export interface EvidenceHistory {
  records: EvidenceRecord[];
  retractions: Retraction[];
}

export function isRetraction(value: unknown): value is Retraction {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const { type, schemaVersion, id, at, target, scope, note } = value as Record<string, unknown>;
  return (
    type === "retraction" &&
    schemaVersion === 1 &&
    isText(id) &&
    isText(at) &&
    isText(target) &&
    RETRACTION_SCOPES.some((option) => option === scope) &&
    (note === undefined || typeof note === "string")
  );
}

/** The retractions that no other active retraction has taken back. */
export function activeRetractions(
  retractions: readonly Retraction[],
): Retraction[] {
  const known = new Map<string, boolean>();
  const isActive = ({ id }: Retraction): boolean => {
    const found = known.get(id);
    if (found !== undefined) {
      return found;
    }
    // Set first, so a damaged file in which two target each other still ends.
    known.set(id, false);
    const active = !retractions.some(
      (other) => other.target === id && isActive(other),
    );
    known.set(id, active);
    return active;
  };
  return retractions.filter(isActive);
}

/** The evidence that counts: without what was retracted. */
export function effectiveEvidence({
  records,
  retractions,
}: EvidenceHistory): EvidenceRecord[] {
  const scopes = new Map<string, Set<RetractionScope>>();
  for (const { target, scope } of activeRetractions(retractions)) {
    scopes.set(target, (scopes.get(target) ?? new Set()).add(scope));
  }
  return records.flatMap((record) => {
    const retracted = scopes.get(record.id);
    if (retracted?.has("record")) {
      return [];
    }
    if (retracted?.has("misconception")) {
      const { misconception: _misconception, ...rest } = record;
      return [rest];
    }
    return [record];
  });
}

/** What the learner asks for; the rest of a Retraction is filled in by code. */
export type RetractArgs = Pick<Retraction, "target" | "scope" | "note">;

/** Why this cannot be retracted, or undefined if it can. */
export function findRetractError(
  { target, scope }: RetractArgs,
  history: EvidenceHistory,
): string | undefined {
  if (!RETRACTION_SCOPES.some((option) => option === scope)) {
    return `unknown scope "${scope}"`;
  }
  const active = activeRetractions(history.retractions);
  if (active.some((item) => item.target === target && item.scope === scope)) {
    return `"${target}" is already retracted`;
  }
  const record = history.records.find(({ id }) => id === target);
  if (record) {
    return scope === "misconception" && record.misconception === undefined
      ? `"${target}" has no misconception`
      : undefined;
  }
  if (!active.some(({ id }) => id === target)) {
    return `nothing to retract with id "${target}"`;
  }
  return scope === "record"
    ? undefined
    : "a retraction can only be taken back as a whole";
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}
