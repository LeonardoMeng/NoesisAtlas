import {
  EVIDENCE_FORMS,
  EVIDENCE_HINTS,
  EVIDENCE_LAYERS,
  EVIDENCE_OUTCOMES,
  findMissingQuote,
  normalizeWhitespace,
  parseRecordEvidenceArgs,
  type EvidenceRecord,
  type RecordEvidenceArgs,
} from "./evidence";
import type { EvidenceLog } from "./evidence-log";
import { openMisconceptions } from "./mastery";
import type { Point } from "./points";
import type { Session, SessionEvent } from "./session";
import type { ToolDefinition, ToolResult } from "./tools";

export interface RecordEvidenceToolOptions {
  session: Session;
  evidenceLog: EvidenceLog;
  points: readonly Point[];
  /** Evidence from every device. A misconception to resolve may be in any of them. */
  loadEvidence: () => Promise<EvidenceRecord[]>;
  /** Injectable for deterministic tests. */
  nextId?: () => string;
}

/**
 * The model reports what it saw; code checks the quotes, fills in the facts
 * (id, time, session, answer event) and appends. No user confirmation: ADR-0003.
 */
export function createRecordEvidenceTool({
  session,
  evidenceLog,
  points,
  loadEvidence,
  nextId = () => `ev_${crypto.randomUUID()}`,
}: RecordEvidenceToolOptions): ToolDefinition {
  return {
    spec: {
      name: "record_evidence",
      description:
        "Record how the learner did in their latest message. Call it only when that message answers a question you asked, once per knowledge point, before you give feedback.",
      inputSchema: {
        type: "object",
        properties: {
          pointId: { type: "string", description: "Id of an existing point." },
          layer: {
            type: "string",
            enum: [...EVIDENCE_LAYERS],
            description:
              "L1 awareness, L2 understanding, L3 mechanism, L4 application, L5 transfer, L6 creation. Judge by how the learner answered, not by what the question aimed at.",
          },
          question: { type: "string", description: "What you asked." },
          quotes: {
            type: "array",
            items: { type: "string" },
            minItems: 1,
            description:
              "The learner's exact words from their latest message. To skip text, use several quotes; never use an ellipsis or paraphrase.",
          },
          outcome: {
            type: "string",
            enum: [...EVIDENCE_OUTCOMES],
            description: 'Use "unknown" when the learner says they do not know.',
          },
          reason: {
            type: "string",
            description: "One sentence: why this outcome, and what it is based on.",
          },
          hint: {
            type: "string",
            enum: [...EVIDENCE_HINTS],
            description:
              '"hinted" if you gave a clue, "told" if you had just explained the answer.',
          },
          hintNote: {
            type: "string",
            description: 'What the hint was. Required unless hint is "none".',
          },
          form: {
            type: "string",
            enum: [...EVIDENCE_FORMS],
            description:
              "What the question asked for: recall a fact, explain why or how, compare two things, predict what happens, calculate, write or read code, or handle a new scenario.",
          },
          misconception: {
            type: "string",
            description:
              "Only when the answer shows a wrong belief, not just a gap: that belief in one sentence, in the learner's language.",
          },
          resolves: {
            type: "array",
            items: { type: "string" },
            description:
              "Ids of listed open misconceptions that this answer, correct and without a hint, shows are gone.",
          },
        },
        required: [
          "pointId",
          "layer",
          "question",
          "quotes",
          "outcome",
          "reason",
          "hint",
          "form",
        ],
        additionalProperties: false,
      },
    },

    async execute(input) {
      const parsed = parseRecordEvidenceArgs(input);
      if (!parsed.ok) {
        return toolError(parsed.error);
      }
      const { args } = parsed;
      if (args.form === undefined) {
        return toolError(`"form" must be one of ${EVIDENCE_FORMS.join(", ")}`);
      }

      if (!points.some((point) => point.id === args.pointId)) {
        return toolError(`unknown pointId "${args.pointId}"`);
      }

      const answer = session.events.filter(isUserMessage).at(-1);
      if (!answer) {
        return toolError("there is no learner message to record");
      }

      const missing = findMissingQuote(args.quotes, answer.content);
      if (missing !== undefined) {
        return toolError(
          `quote not found in the learner's latest message, copy it exactly: "${missing}"`,
        );
      }

      const duplicate = findDuplicate(
        args,
        answer,
        session,
        await evidenceLog.load(),
      );
      if (duplicate) {
        return { content: `already recorded: ${duplicate.id}` };
      }

      if (args.resolves) {
        if (args.outcome !== "correct" || args.hint !== "none") {
          return toolError(
            '"resolves" needs a correct answer without a hint; leave it out',
          );
        }
        const open = openMisconceptions(await loadEvidence());
        const wrong = args.resolves.find(
          (id) =>
            !open.some((item) => item.id === id && item.pointId === args.pointId),
        );
        if (wrong !== undefined) {
          return toolError(`no open misconception "${wrong}" on this point`);
        }
      }

      const record: EvidenceRecord = {
        ...args,
        id: nextId(),
        schemaVersion: 1,
        at: answer.at,
        sessionId: session.id,
        answerEventId: answer.id,
        source: "chat",
      };
      // If this throws, runTurn reports an error, so "recorded" is never a lie.
      await evidenceLog.append(record);
      return { content: `recorded: ${record.id}` };
    },
  };
}

type UserMessage = Extract<SessionEvent, { type: "user_message" }>;

function isUserMessage(event: SessionEvent): event is UserMessage {
  return event.type === "user_message";
}

/**
 * Same point and layer, and either the same message, or the same text sent
 * again for the same question. The question matters: "I don't know" twice, to
 * two different questions, is two facts.
 */
function findDuplicate(
  args: RecordEvidenceArgs,
  answer: UserMessage,
  session: Session,
  records: readonly EvidenceRecord[],
): EvidenceRecord | undefined {
  return records.find((record) => {
    if (
      record.sessionId !== session.id ||
      record.pointId !== args.pointId ||
      record.layer !== args.layer
    ) {
      return false;
    }
    if (record.answerEventId === answer.id) {
      return true;
    }
    const earlier = session.events.find(
      (event) => event.id === record.answerEventId,
    );
    return (
      earlier !== undefined &&
      normalizeWhitespace(earlier.content) ===
        normalizeWhitespace(answer.content) &&
      normalizeWhitespace(record.question) === normalizeWhitespace(args.question)
    );
  });
}

function toolError(message: string): ToolResult {
  return { content: `record_evidence: ${message}`, isError: true };
}
