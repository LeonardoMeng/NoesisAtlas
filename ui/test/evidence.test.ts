import type { EvidenceHistory, EvidenceRecord, Retraction } from '@noesis/core'
import { expect, it } from 'vitest'
import { createChatStore } from '../src/chat/store'
import { fixtureLearning } from '../src/dev/fixture-learning'
import { createMemoryClient } from '../src/dev/memory-client'
import { createScriptedChat } from '../src/dev/scripted-chat'
import { evidenceItems, FILTERS, matchesFilter, retractionImpact } from '../src/evidence/history'
import { createAppStore } from '../src/store'

const now = new Date(2026, 11, 24, 12)

function record(id: string, day: number, changes: Partial<EvidenceRecord> = {}): EvidenceRecord {
  return {
    id,
    schemaVersion: 1,
    pointId: 'attention',
    layer: 'L3',
    question: '?',
    quotes: ['a'],
    outcome: 'correct',
    reason: 'r',
    hint: 'none',
    form: 'explain',
    at: new Date(2026, 11, day, 12).toISOString(),
    sessionId: 's',
    answerEventId: `answer-${id}`,
    source: 'chat',
    ...changes,
  }
}

const retraction = (target: string, scope: Retraction['scope']): Retraction => ({
  type: 'retraction',
  schemaVersion: 1,
  id: `rt_${target}`,
  at: now.toISOString(),
  target,
  scope,
})

const wrong = record('wrong', 21, { outcome: 'incorrect', misconception: 'Sums to 1' })
const records = [record('first', 20), wrong, record('last', 22, { form: 'predict' })]
const history: EvidenceHistory = { records, retractions: [] }
const item = (from: EvidenceHistory, id: string) => evidenceItems(from).find((each) => each.record.id === id)!

it('lists evidence newest first and tells a retracted misconception from a resolved one', () => {
  expect(evidenceItems(history).map((each) => each.record.id)).toEqual(['last', 'wrong', 'first'])
  expect(item(history, 'wrong').misconception).toBe('open')

  const resolver = record('fix', 23, { resolves: ['wrong'] })
  const resolved = { records: [...records, resolver], retractions: [] }
  expect(item(resolved, 'wrong')).toMatchObject({ misconception: 'resolved', resolvedBy: { id: 'fix' } })
  expect(item(resolved, 'fix').resolves).toEqual([wrong])

  const retracted = { records, retractions: [retraction('wrong', 'misconception')] }
  expect(item(retracted, 'wrong')).toMatchObject({ misconception: 'retracted', retracted: false })
})

it('filters', () => {
  const filtersOf = (from: EvidenceHistory) => FILTERS.filter((id) => matchesFilter(item(from, 'wrong'), id))
  expect(filtersOf(history)).toEqual(['all', 'misconception', 'missed'])
  expect(filtersOf({ records, retractions: [retraction('wrong', 'misconception')] })).toEqual([
    'all',
    'missed',
    'retracted',
  ])
  expect(filtersOf({ records, retractions: [retraction('wrong', 'record')] })).toEqual(['all', 'retracted'])
})

it('previews what a retraction changes', () => {
  expect(retractionImpact(history, wrong, 'record', now)).toMatchObject({
    layers: [{ before: { layer: 'L3', status: 'learning' }, after: { status: 'mastered' } }],
    cleared: [{ id: 'wrong' }],
    reopened: [],
  })
  const resolver = record('fix', 23, { resolves: ['wrong'] })
  const resolved = { records: [...records, resolver], retractions: [] }
  expect(retractionImpact(resolved, resolver, 'record', now)).toMatchObject({
    layers: [{ before: { status: 'mastered' }, after: { status: 'learning' } }],
    reopened: [{ id: 'wrong' }],
  })
})

it('retracts and restores through the store, and mastery follows', async () => {
  const store = createChatStore(createScriptedChat('Hi', 0, fixtureLearning))
  const misconceptions = () => store.getState().mastery.flatMap((each) => each.misconceptions)
  await store.getState().refresh()
  const target = misconceptions()[0]!.id

  expect(await store.getState().retract({ target, scope: 'misconception', note: 'I said that' })).toBe(true)
  expect(misconceptions()).toEqual([])
  expect(await store.getState().retract({ target, scope: 'misconception' })).toBe(false)
  expect(store.getState().error).toContain('already retracted')

  const [made] = store.getState().evidence.retractions
  expect(await store.getState().retract({ target: made!.id, scope: 'record' })).toBe(true)
  expect(misconceptions()).toHaveLength(1)
  expect(store.getState().error).toBeNull()
})

it('opens the evidence of one topic', () => {
  const store = createAppStore(createMemoryClient('Notes', {}), 'home')
  store.getState().openEvidence('attention')
  expect(store.getState()).toMatchObject({ section: 'evidence', evidenceTopic: 'attention' })
})
