import { daysBetween, type LayerMastery, type Misconception, type Point, type PointMastery } from '@noesis/core'

/** A point together with what the evidence says about it. */
export interface Topic {
  point: Point
  mastery: PointMastery
}

export interface DomainGroup {
  /** Null for points that name no domain. */
  name: string | null
  topics: Topic[]
}

export type LayerStatus = LayerMastery['status']

/** Something to practice: a misconception to clear, or a layer to work on. */
export type Task = { topic: Topic; layer: LayerMastery['layer']; misconception?: Misconception }

export function joinTopics(points: readonly Point[], mastery: readonly PointMastery[]): Topic[] {
  const byId = new Map(mastery.map((item) => [item.pointId, item]))
  return points.flatMap((point) => {
    const found = byId.get(point.id)
    return found ? [{ point, mastery: found }] : []
  })
}

/** Groups keep the order of their first topic; topics without a domain come last. */
export function groupByDomain(topics: readonly Topic[]): DomainGroup[] {
  const groups = new Map<string | null, Topic[]>()
  for (const topic of topics) {
    const name = topic.point.domain ?? null
    groups.set(name, [...(groups.get(name) ?? []), topic])
  }
  return [...groups]
    .map(([name, members]) => ({ name, topics: members }))
    .sort((a, b) => Number(a.name === null) - Number(b.name === null))
}

export function countLayers(topics: readonly Topic[]): Record<LayerStatus, number> {
  const counts = { unknown: 0, learning: 0, mastered: 0, review: 0 }
  for (const { mastery } of topics) {
    for (const { status } of mastery.layers) counts[status] += 1
  }
  return counts
}

/** The lowest layer that is not mastered, or null when all six are. */
export function nextLayer({ mastery }: Topic): LayerMastery | null {
  return mastery.layers.find((layer) => layer.status !== 'mastered') ?? null
}

const byLastAt = (a: Topic, b: Topic): number =>
  Date.parse(a.mastery.lastAt ?? '') - Date.parse(b.mastery.lastAt ?? '')

/** What is due now. Reviews start with the topic left alone the longest. */
export function dueTasks(topics: readonly Topic[]): { misconceptions: Task[]; reviews: Task[] } {
  return {
    misconceptions: topics.flatMap((topic) =>
      topic.mastery.misconceptions.map((misconception) => ({
        topic,
        layer: misconception.layer,
        misconception,
      })),
    ),
    reviews: topics
      .filter((topic) => topic.mastery.lastAt !== null)
      .sort(byLastAt)
      .flatMap((topic) =>
        topic.mastery.layers
          .filter((layer) => layer.status === 'review')
          .map(({ layer }) => ({ topic, layer })),
      ),
  }
}

/**
 * What to learn when nothing is due: go on with the topic practiced last, but
 * not twice on one day, since mastery needs two days. Then the first new topic.
 */
export function suggestTask(topics: readonly Topic[], now: Date): Task | null {
  const open = topics.flatMap((topic) => {
    const next = nextLayer(topic)
    return next ? [{ topic, layer: next.layer }] : []
  })
  const started = open
    .filter(({ topic: { mastery } }) => mastery.lastAt && daysBetween(new Date(mastery.lastAt), now) > 0)
    .sort((a, b) => byLastAt(b.topic, a.topic))
  return started[0] ?? open.find(({ topic }) => topic.mastery.lastAt === null) ?? open[0] ?? null
}
