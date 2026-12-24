import type { Point, SessionEvent } from '@noesis/core'

export interface ChatSummary {
  id: string
  /** The learner's first message, shortened. */
  title: string
  updatedAt: string
}

/** What happens during a turn. `event` is what the session log stores. */
export type ChatUpdate =
  | { type: 'text_delta'; text: string }
  | { type: 'event'; event: SessionEvent }

/** A value, not an exception: error classes do not survive Electron IPC. */
export type TurnOutcome = { status: 'completed' | 'stopped' } | { status: 'failed'; message: string }

/** How the UI talks to the tutor. One turn runs at a time. */
export interface ChatClient {
  /** The model that answers, or null when none is configured. */
  model(): Promise<string | null>
  /** Stored chats, latest first. */
  list(): Promise<ChatSummary[]>
  /** The chat's history; empty for an id that has not been used yet. */
  open(chatId: string): Promise<readonly SessionEvent[]>
  /** Runs one turn. Its updates arrive through `subscribe` before this resolves. */
  send(chatId: string, text: string): Promise<TurnOutcome>
  stop(): Promise<void>
  subscribe(callback: (chatId: string, update: ChatUpdate) => void): () => void

  points: {
    list(): Promise<Point[]>
    create(title: string): Promise<Point>
  }
}
