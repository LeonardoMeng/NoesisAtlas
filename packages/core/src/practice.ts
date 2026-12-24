import {
  daysBetween,
  type LayerMastery,
  type Misconception,
  type PointMastery,
} from "./mastery";
import type { Point } from "./points";

/**
 * What to practice, derived from mastery. Home and get_learning_context both
 * use this file, so the learner and the tutor see the same answer.
 */

/** A point together with what the evidence says about it. */
export interface Topic {
  point: Point;
  mastery: PointMastery;
}

/** Something to practice: a misconception to clear, or a layer to work on. */
export interface Task {
  topic: Topic;
  layer: LayerMastery["layer"];
  misconception?: Misconception;
}

export function joinTopics(
  points: readonly Point[],
  mastery: readonly PointMastery[],
): Topic[] {
  const byId = new Map(mastery.map((item) => [item.pointId, item]));
  return points.flatMap((point) => {
    const found = byId.get(point.id);
    return found ? [{ point, mastery: found }] : [];
  });
}

/** The lowest layer that is not mastered, or null when all six are. */
export function nextLayer({ mastery }: Topic): LayerMastery | null {
  return mastery.layers.find((layer) => layer.status !== "mastered") ?? null;
}

const byLastAt = (a: Topic, b: Topic): number =>
  Date.parse(a.mastery.lastAt ?? "") - Date.parse(b.mastery.lastAt ?? "");

/** Every layer with this status, starting with the topic left alone the longest. */
export function layersToPractice(
  topics: readonly Topic[],
  status: "learning" | "review",
): Task[] {
  return topics
    .filter((topic) => topic.mastery.lastAt !== null)
    .sort(byLastAt)
    .flatMap((topic) =>
      topic.mastery.layers
        .filter((layer) => layer.status === status)
        .map(({ layer }) => ({ topic, layer })),
    );
}

/** What is due now. */
export function dueTasks(topics: readonly Topic[]): {
  misconceptions: Task[];
  reviews: Task[];
} {
  return {
    misconceptions: topics.flatMap((topic) =>
      topic.mastery.misconceptions.map((misconception) => ({
        topic,
        layer: misconception.layer,
        misconception,
      })),
    ),
    reviews: layersToPractice(topics, "review"),
  };
}

/**
 * What to learn when nothing is due: go on with the topic practiced last, but
 * not twice on one day, since mastery needs two days. Then the first new topic.
 */
export function suggestTask(topics: readonly Topic[], now: Date): Task | null {
  const open = topics.flatMap((topic) => {
    const next = nextLayer(topic);
    return next ? [{ topic, layer: next.layer }] : [];
  });
  const started = open
    .filter(
      ({ topic: { mastery } }) =>
        mastery.lastAt && daysBetween(new Date(mastery.lastAt), now) > 0,
    )
    .sort((a, b) => byLastAt(b.topic, a.topic));
  return (
    started[0] ??
    open.find(({ topic }) => topic.mastery.lastAt === null) ??
    open[0] ??
    null
  );
}

/** Where to start today: a misconception, then a review, then something to learn. */
export function firstTask(topics: readonly Topic[], now: Date): Task | null {
  const { misconceptions, reviews } = dueTasks(topics);
  return misconceptions[0] ?? reviews[0] ?? suggestTask(topics, now);
}
