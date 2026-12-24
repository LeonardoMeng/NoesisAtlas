import {
  computeMastery,
  type EvidenceRecord,
  type Point,
  type SessionEvent,
  type SessionEventDraft,
} from '@noesis/core'
import type { ChatClient, ChatUpdate } from '../chat/client'

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** A tutor with one canned reply, so the chat page can be worked on without a model. */
export function createScriptedChat(
  reply: string,
  delayMs = 15,
  learning: { points: readonly Point[]; evidence: readonly EvidenceRecord[] } = { points: [], evidence: [] },
): ChatClient {
  const chats = new Map<string, SessionEvent[]>()
  const points: Point[] = [...learning.points]
  const listeners = new Set<(chatId: string, update: ChatUpdate) => void>()
  let stopped = false

  const emit = (chatId: string, update: ChatUpdate): void => {
    for (const listener of listeners) listener(chatId, update)
  }

  return {
    model: async () => 'scripted',
    list: async () =>
      [...chats].reverse().map(([id, events]) => ({
        id,
        title: events[0]?.type === 'user_message' ? events[0].content : id,
        updatedAt: events.at(-1)?.at ?? '',
      })),
    open: async (chatId) => [...(chats.get(chatId) ?? [])],
    stop: async () => {
      stopped = true
    },
    decideEdit: async () => {},
    subscribe: (callback) => {
      listeners.add(callback)
      return () => listeners.delete(callback)
    },
    send: async (chatId, text) => {
      stopped = false
      const events = chats.get(chatId) ?? []
      chats.set(chatId, events)
      const append = (draft: SessionEventDraft): void => {
        const event = { ...draft, id: crypto.randomUUID(), at: new Date().toISOString() }
        events.push(event)
        emit(chatId, { type: 'event', event })
      }

      append({ type: 'user_message', content: text })
      for (let at = 0; at < reply.length; at += 4) {
        await wait(delayMs)
        if (stopped) return { status: 'stopped' }
        emit(chatId, { type: 'text_delta', text: reply.slice(at, at + 4) })
      }
      append({ type: 'assistant_message', content: reply })
      return { status: 'completed' }
    },
    points: {
      list: async () => [...points],
      mastery: async () => points.map(({ id }) => computeMastery(id, learning.evidence, new Date())),
      create: async (title) => {
        const point = { id: title, title }
        points.push(point)
        return point
      },
    },
  }
}
