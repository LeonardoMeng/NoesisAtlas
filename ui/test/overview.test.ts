import { computeMastery } from '@noesis/core'
import { expect, it } from 'vitest'
import { createChatStore } from '../src/chat/store'
import { fixtureLearning } from '../src/dev/fixture-learning'
import { createMemoryClient } from '../src/dev/memory-client'
import { createScriptedChat } from '../src/dev/scripted-chat'
import { countLayers, dueTasks, groupByDomain, joinTopics, nextLayer, suggestTask } from '../src/home/overview'
import { createAppStore } from '../src/store'

const now = new Date()
const topics = joinTopics(
  fixtureLearning.points,
  fixtureLearning.points.map(({ id }) => computeMastery(id, fixtureLearning.evidence, now)),
)
const topic = (id: string) => topics.find(({ point }) => point.id === id)!

it('groups topics by domain, those without one last', () => {
  expect(groupByDomain(topics).map(({ name, topics }) => [name, topics.length])).toEqual([
    ['数学基础', 1],
    ['机器学习', 2],
    ['Transformer 与大模型', 2],
    [null, 1],
  ])
})

it('counts layers and finds the next one, even below a mastered layer', () => {
  expect(countLayers(topics)).toEqual({ unknown: 27, learning: 3, mastered: 5, review: 1 })
  expect(nextLayer(topic('linear-regression'))?.layer).toBe('L3')
  expect(nextLayer(topic('rlhf'))?.layer).toBe('L1')
})

it('lists open misconceptions and reviews', () => {
  const { misconceptions, reviews } = dueTasks(topics)
  expect(misconceptions).toMatchObject([{ layer: 'L3', topic: { point: { id: 'attention' } } }])
  expect(reviews).toMatchObject([{ layer: 'L1', topic: { point: { id: 'logistic-regression' } } }])
})

it('suggests going on with the last topic, but a new one if that was today', () => {
  expect(suggestTask(topics, now)).toMatchObject({ layer: 'L1', topic: { point: { id: 'attention' } } })
  const today = { ...topic('attention'), mastery: { ...topic('attention').mastery, lastAt: now.toISOString() } }
  expect(suggestTask([today, topic('rlhf')], now)?.topic.point.id).toBe('rlhf')
  expect(suggestTask([today], now)?.topic.point.id).toBe('attention')
  expect(suggestTask([], now)).toBeNull()
})

it('loads mastery with the points', async () => {
  const store = createChatStore(createScriptedChat('Hi', 0, fixtureLearning))
  await store.getState().refresh()
  expect(store.getState().mastery).toHaveLength(fixtureLearning.points.length)
})

it('starts on Home, and opens Notes with a page', async () => {
  localStorage.clear()
  const store = createAppStore(createMemoryClient('Notes', { 'A.md': 'one' }), 'home')
  await store.getState().boot()
  expect(store.getState()).toMatchObject({ section: 'home', activeRel: 'A.md' })
  await store.getState().openPage('A.md')
  expect(store.getState().section).toBe('notes')
})
