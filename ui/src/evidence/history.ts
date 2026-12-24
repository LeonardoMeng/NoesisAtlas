import {
  activeRetractions,
  computeMastery,
  effectiveEvidence,
  progressPercent,
  type EvidenceHistory,
  type EvidenceRecord,
  type LayerMastery,
  type Misconception,
  type Retraction,
  type RetractionScope,
} from '@noesis/core'

/** One evidence record together with what happened to it later. */
export interface EvidenceItem {
  record: EvidenceRecord
  /** Active retractions of the record or its misconception. */
  retractions: Retraction[]
  /** The record no longer counts at all. */
  retracted: boolean
  /** Null when no misconception was recorded. `retracted`: the teacher was wrong; `resolved`: learned since. */
  misconception: 'open' | 'resolved' | 'retracted' | null
  resolvedBy: EvidenceRecord | null
  /** The misconceptions this answer resolved. */
  resolves: EvidenceRecord[]
}

/** Newest first. */
export function evidenceItems(history: EvidenceHistory): EvidenceItem[] {
  const active = activeRetractions(history.retractions)
  const byId = new Map(history.records.map((record) => [record.id, record]))
  const resolvedBy = new Map<string, EvidenceRecord>()
  for (const record of effectiveEvidence(history)) {
    for (const id of record.resolves ?? []) resolvedBy.set(id, record)
  }
  return history.records
    .map((record) => {
      const retractions = active.filter(({ target }) => target === record.id)
      const retracted = retractions.some(({ scope }) => scope === 'record')
      const resolver = resolvedBy.get(record.id) ?? null
      return {
        record,
        retractions,
        retracted,
        misconception:
          record.misconception === undefined
            ? null
            : retractions.length > 0
              ? ('retracted' as const)
              : resolver
                ? ('resolved' as const)
                : ('open' as const),
        resolvedBy: resolver,
        resolves: (record.resolves ?? []).flatMap((id) => byId.get(id) ?? []),
      }
    })
    .sort((a, b) => Date.parse(b.record.at) - Date.parse(a.record.at))
}

export const FILTERS = ['all', 'misconception', 'missed', 'retracted'] as const
export type EvidenceFilter = (typeof FILTERS)[number]

export function matchesFilter(item: EvidenceItem, filter: EvidenceFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'misconception':
      return item.misconception === 'open' || item.misconception === 'resolved'
    case 'missed':
      return !item.retracted && item.record.outcome !== 'correct'
    case 'retracted':
      return item.retractions.length > 0
  }
}

export interface Impact {
  layers: { before: LayerMastery; after: LayerMastery }[]
  /** Misconceptions that stop counting, and ones that become open again. */
  cleared: Misconception[]
  reopened: Misconception[]
}

/** What retracting this would change in the learner's progress. */
export function retractionImpact(
  history: EvidenceHistory,
  record: EvidenceRecord,
  scope: RetractionScope,
  now: Date,
): Impact {
  const preview: Retraction = {
    type: 'retraction',
    schemaVersion: 1,
    id: 'preview',
    at: now.toISOString(),
    target: record.id,
    scope,
  }
  const mastery = (retractions: Retraction[]) =>
    computeMastery(record.pointId, effectiveEvidence({ records: history.records, retractions }), now)
  const before = mastery(history.retractions)
  const after = mastery([...history.retractions, preview])
  const missingFrom = (others: Misconception[], items: Misconception[]) =>
    items.filter(({ id }) => !others.some((other) => other.id === id))
  return {
    layers: before.layers.flatMap((layer, index) => {
      const next = after.layers[index]
      return next &&
        (next.status !== layer.status || progressPercent(next.checks) !== progressPercent(layer.checks))
        ? [{ before: layer, after: next }]
        : []
    }),
    cleared: missingFrom(after.misconceptions, before.misconceptions),
    reopened: missingFrom(before.misconceptions, after.misconceptions),
  }
}
