/**
 * Evidence: one fact about how the learner performed, once.
 * This file is pure: types and checks, no IO. See ADR-0003.
 */

export const EVIDENCE_LAYERS = ["L1", "L2", "L3", "L4", "L5", "L6"] as const;
export const EVIDENCE_OUTCOMES = [
  "correct",
  "partial",
  "incorrect",
  "unknown",
] as const;
export const EVIDENCE_HINTS = ["none", "hinted", "told"] as const;

/** What the teacher (the model) fills in when it calls record_evidence. */
export interface RecordEvidenceArgs {
  pointId: string;
  layer: (typeof EVIDENCE_LAYERS)[number];
  question: string;
  /** Verbatim excerpts of the learner's answer. */
  quotes: string[];
  outcome: (typeof EVIDENCE_OUTCOMES)[number];
  reason: string;
  hint: (typeof EVIDENCE_HINTS)[number];
  /** What the hint was. Required unless hint is "none". */
  hintNote?: string;
}

/** One line of evidence.jsonl: the args plus the facts code fills in. */
export interface EvidenceRecord extends RecordEvidenceArgs {
  id: string;
  schemaVersion: 1;
  /** When the learner answered, not when the record was written. */
  at: string;
  sessionId: string;
  /** The user_message event that holds the full answer. */
  answerEventId: string;
  source: "chat";
}

export type ParseResult =
  | { ok: true; args: RecordEvidenceArgs }
  | { ok: false; error: string };

/** Turn untrusted model output into RecordEvidenceArgs, or say what is wrong. */
export function parseRecordEvidenceArgs(value: unknown): ParseResult {
  if (!isRecord(value)) {
    return fail("expected an object");
  }

  const { pointId, layer, question, quotes, outcome, reason, hint, hintNote } =
    value;

  if (!isText(pointId)) return fail('"pointId" must be a non-empty string');
  if (!isOneOf(EVIDENCE_LAYERS, layer)) {
    return fail(`"layer" must be one of ${EVIDENCE_LAYERS.join(", ")}`);
  }
  if (!isText(question)) return fail('"question" must be a non-empty string');
  if (!Array.isArray(quotes) || quotes.length === 0 || !quotes.every(isText)) {
    return fail('"quotes" must be a non-empty array of non-empty strings');
  }
  if (!isOneOf(EVIDENCE_OUTCOMES, outcome)) {
    return fail(`"outcome" must be one of ${EVIDENCE_OUTCOMES.join(", ")}`);
  }
  if (!isText(reason)) return fail('"reason" must be a non-empty string');
  if (!isOneOf(EVIDENCE_HINTS, hint)) {
    return fail(`"hint" must be one of ${EVIDENCE_HINTS.join(", ")}`);
  }
  if (hintNote !== undefined && typeof hintNote !== "string") {
    return fail('"hintNote" must be a string');
  }
  if (hint !== "none" && !isText(hintNote)) {
    return fail('"hintNote" is required unless "hint" is "none"');
  }

  // Copy known fields only, so extra ones from the model are never stored.
  return {
    ok: true,
    args: {
      pointId,
      layer,
      question,
      quotes,
      outcome,
      reason,
      hint,
      ...(isText(hintNote) ? { hintNote } : {}),
    },
  };
}

/** The first quote that is not in the answer, ignoring whitespace differences. */
export function findMissingQuote(
  quotes: readonly string[],
  answer: string,
): string | undefined {
  const haystack = normalizeWhitespace(answer);
  return quotes.find((quote) => !haystack.includes(normalizeWhitespace(quote)));
}

export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function isEvidenceRecord(value: unknown): value is EvidenceRecord {
  return (
    isRecord(value) &&
    parseRecordEvidenceArgs(value).ok &&
    isText(value.id) &&
    value.schemaVersion === 1 &&
    isText(value.at) &&
    isText(value.sessionId) &&
    isText(value.answerEventId) &&
    value.source === "chat"
  );
}

function fail(error: string): ParseResult {
  return { ok: false, error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isText(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

function isOneOf<T extends string>(
  options: readonly T[],
  value: unknown,
): value is T {
  return options.some((option) => option === value);
}
