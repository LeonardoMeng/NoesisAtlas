import type { LayerMastery, Topic } from '@noesis/core'

export interface DomainGroup {
  /** Null for points that name no domain. */
  name: string | null
  topics: Topic[]
}

export type LayerStatus = LayerMastery['status']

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
