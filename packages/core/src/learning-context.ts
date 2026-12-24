import type { EvidenceRecord } from "./evidence";
import {
  computeMastery,
  daysBetween,
  isUnaidedCorrect,
  progressPercent,
  type Layer,
} from "./mastery";
import type { Point } from "./points";
import {
  dueTasks,
  firstTask,
  joinTopics,
  layersToPractice,
  type Task,
  type Topic,
} from "./practice";
import type { ToolDefinition } from "./tools";

/** Longer lists are cut, and say so. */
const MAX_ITEMS = 10;
const MAX_ANSWERS = 3;
const MAX_QUESTION_CHARS = 200;

const LAYER_NAMES: Record<Layer, string> = {
  L1: "awareness",
  L2: "understanding",
  L3: "mechanism",
  L4: "application",
  L5: "transfer",
  L6: "creation",
};

export interface LearningContextToolOptions {
  points: readonly Point[];
  /** Evidence that counts, from every device: without what was retracted. */
  loadEvidence: () => Promise<EvidenceRecord[]>;
  /** Injectable for deterministic tests. */
  now?: () => Date;
}

/**
 * Lets the tutor read what the evidence shows, before it teaches. Code works
 * out every status; the tutor cannot change one. See ADR-0003 and ADR-0006.
 */
export function createLearningContextTool({
  points,
  loadEvidence,
  now = () => new Date(),
}: LearningContextToolOptions): ToolDefinition {
  return {
    spec: {
      name: "get_learning_context",
      description:
        "Read what the learner has shown they know. With pointId: every layer of that knowledge point, what each still needs, open misconceptions and recent answers. Without pointId: what is due for review, weak or misunderstood across all points, and where to start.",
      inputSchema: {
        type: "object",
        properties: {
          pointId: {
            type: "string",
            description: "Id of an existing point. Leave it out for all points.",
          },
        },
        additionalProperties: false,
      },
    },

    async execute(args) {
      const pointId = (args as { pointId?: unknown } | null)?.pointId ?? "";
      if (typeof pointId !== "string") {
        return {
          content: 'get_learning_context: "pointId" must be a string',
          isError: true,
        };
      }
      if (pointId !== "" && !points.some(({ id }) => id === pointId)) {
        return {
          content: `get_learning_context: unknown pointId "${pointId}"`,
          isError: true,
        };
      }

      const evidence = await loadEvidence();
      const today = now();
      const topics = joinTopics(
        points,
        points.map(({ id }) => computeMastery(id, evidence, today)),
      );
      const topic = topics.find(({ point }) => point.id === pointId);
      return {
        content: topic
          ? describeTopic(topic, topics, evidence, today)
          : describeAll(topics, evidence, today),
      };
    },
  };
}

function describeTopic(
  topic: Topic,
  topics: readonly Topic[],
  evidence: readonly EvidenceRecord[],
  now: Date,
): string {
  const { point, mastery } = topic;
  const lines = [
    `${point.id}: ${point.title}`,
    `Last practiced: ${mastery.lastAt === null ? "never" : day(mastery.lastAt, now)}`,
    "",
    "Layers, each judged only on its own evidence:",
  ];
  for (const { layer } of mastery.layers) {
    lines.push(`- ${layerName(layer)}: ${describeLayer({ topic, layer }, evidence, now)}`);
    for (const record of answersTo(point.id, layer, evidence).slice(-MAX_ANSWERS).reverse()) {
      lines.push(`  - ${describeAnswer(record, now)}`);
    }
  }

  lines.push(
    "",
    ...section(
      "Open misconceptions",
      mastery.misconceptions.map(
        ({ id, layer, text, at }) => `${id} (${layer}, ${day(at, now)}): ${text}`,
      ),
    ),
  );

  const first = topics.filter((other) => point.prerequisites?.includes(other.point.id));
  if (first.length > 0) {
    lines.push(
      "",
      ...section(
        "Points to learn before this one",
        first.map(
          (other) =>
            `${name(other)}: ${other.mastery.layers
              .map(({ layer, status }) => `${layer} ${status}`)
              .join(", ")}`,
        ),
      ),
    );
  }
  return lines.join("\n");
}

function describeAll(
  topics: readonly Topic[],
  evidence: readonly EvidenceRecord[],
  now: Date,
): string {
  const { misconceptions, reviews } = dueTasks(topics);
  const first = firstTask(topics, now);

  const layerItem = (task: Task): string =>
    `${name(task.topic)}, ${layerName(task.layer)}: ${describeLayer(task, evidence, now)}`;
  const misconceptionItem = ({ topic, layer, misconception }: Task): string =>
    `${name(topic)}, ${layerName(layer)}: ${misconception!.text} (${misconception!.id}, ${day(misconception!.at, now)})`;

  return [
    ...section("Open misconceptions", misconceptions.map(misconceptionItem)),
    "",
    ...section("Due for review", reviews.map(layerItem)),
    "",
    ...section("Weak: started, not mastered", layersToPractice(topics, "learning").map(layerItem)),
    "",
    ...section(
      "No evidence yet",
      topics.filter(({ mastery }) => mastery.lastAt === null).map(name),
    ),
    "",
    first
      ? `Start with: ${first.misconception ? misconceptionItem(first) : layerItem(first)}`
      : "Every layer of every point is mastered.",
  ].join("\n");
}

/** The status, and what is missing. */
function describeLayer(
  { topic: { point, mastery }, layer }: Task,
  evidence: readonly EvidenceRecord[],
  now: Date,
): string {
  const { status, checks } = mastery.layers.find((item) => item.layer === layer)!;
  if (status === "unknown") {
    return "unknown, no evidence either way";
  }
  if (status === "mastered") {
    return "mastered";
  }
  const correct = answersTo(point.id, layer, evidence).filter(isUnaidedCorrect);
  const last = correct.at(-1);
  if (status === "review") {
    return `due for review, last correct ${day(last!.at, now)}. Needs one correct answer without a hint`;
  }

  const forms = [...new Set(correct.flatMap((record) => record.form ?? []))];
  const missing: string[] = [];
  if (!checks.twice) {
    missing.push(last ? "one more correct answer" : "two correct answers");
  }
  if (!checks.forms) {
    missing.push(
      forms.length > 0
        ? `a form of question other than ${forms.join(", ")}`
        : "two different forms of question",
    );
  }
  if (!checks.days) {
    missing.push(
      last ? `a correct answer on a day other than ${date(last.at)}` : "two different days",
    );
  }
  if (mastery.misconceptions.some((misconception) => misconception.layer === layer)) {
    missing.push("its open misconception resolved");
  }
  return `learning, ${progressPercent(checks)}%. Still needs, without hints: ${missing.join("; ")}`;
}

function describeAnswer(
  { at, outcome, hint, form, question }: EvidenceRecord,
  now: Date,
): string {
  const text = question.replace(/\s+/g, " ").trim();
  const asked =
    text.length > MAX_QUESTION_CHARS ? `${text.slice(0, MAX_QUESTION_CHARS)}…` : text;
  const help = hint === "none" ? "no hint" : hint;
  return `${day(at, now)}: ${outcome}, ${help}${form ? `, ${form}` : ""}. Asked: ${asked}`;
}

function answersTo(
  pointId: string,
  layer: Layer,
  evidence: readonly EvidenceRecord[],
): EvidenceRecord[] {
  return evidence
    .filter((record) => record.pointId === pointId && record.layer === layer)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function section(title: string, items: readonly string[]): string[] {
  if (items.length === 0) {
    return [`${title}: none`];
  }
  const more = items.length - MAX_ITEMS;
  return [
    `${title}:`,
    ...items.slice(0, MAX_ITEMS).map((item) => `- ${item}`),
    ...(more > 0 ? [`- and ${more} more`] : []),
  ];
}

const name = ({ point }: Topic): string => `${point.id} (${point.title})`;

const layerName = (layer: Layer): string => `${layer} ${LAYER_NAMES[layer]}`;

/** The learner's calendar day, as in the mastery rules. */
function date(at: string): string {
  const value = new Date(at);
  const two = (part: number): string => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${two(value.getMonth() + 1)}-${two(value.getDate())}`;
}

function day(at: string, now: Date): string {
  const days = daysBetween(new Date(at), now);
  const ago = days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return `${date(at)} (${ago})`;
}
