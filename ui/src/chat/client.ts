import type { EvidenceHistory, Point, PointMastery, RetractArgs, SessionEvent } from '@noesis/core'
import type { NoteEditProposal } from '../notes/note-edit'

export interface ChatSummary {
  id: string
  /** The learner's first message, shortened. */
  title: string
  updatedAt: string
}

/** An edit the turn waits on until `decideEdit`. */
export interface PendingEdit extends NoteEditProposal {
  /** The page the edit is for, as the UI addresses it. */
  relPath: string
  title: string
}

/** What happens during a turn. `event` is what the session log stores. */
export type ChatUpdate =
  | { type: 'text_delta'; text: string }
  | { type: 'event'; event: SessionEvent }
  | { type: 'edit_proposed'; edit: PendingEdit }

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
  /** The learner's answer to a proposed edit. The note is written only on true. */
  decideEdit(id: string, accepted: boolean): Promise<void>
  subscribe(callback: (chatId: string, update: ChatUpdate) => void): () => void

  /** What the learner wants the tutor to do in every chat, whatever folder is open. */
  globalPrompt: {
    load(): Promise<string>
    /** Applies from the next message; rejects when it could not be stored. */
    save(text: string): Promise<void>
  }

  points: {
    list(): Promise<Point[]>
    /** Computed from all evidence as of now, one per point. */
    mastery(): Promise<PointMastery[]>
    create(title: string): Promise<Point>
  }

  evidence: {
    /** Everything recorded, including what was retracted. */
    history(): Promise<EvidenceHistory>
    /** Appends a retraction; rejects when there is nothing to retract. */
    retract(args: RetractArgs): Promise<void>
  }
}
