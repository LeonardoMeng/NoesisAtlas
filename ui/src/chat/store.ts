import type { EvidenceHistory, Point, PointMastery, RetractArgs, SessionEvent } from '@noesis/core'
import { createStore, type StoreApi } from 'zustand/vanilla'
import type { ChatClient, ChatSummary, PendingEdit, TurnOutcome } from './client'

export interface ChatState {
  /** Null when no model is configured; undefined until we know. */
  model: string | null | undefined
  /** Undefined until it is loaded, so an edit can never replace one not shown yet. */
  globalPrompt: string | undefined
  chats: ChatSummary[]
  points: Point[]
  mastery: PointMastery[]
  evidence: EvidenceHistory
  chatId: string
  events: readonly SessionEvent[]
  /** The chat whose turn is running, and the reply it has streamed so far. */
  busyId: string | null
  streaming: string
  /** What the running turn wants to change in a note. */
  edit: PendingEdit | null
  /** How this chat's last turn ended, when it did not complete. */
  interrupted: Exclude<TurnOutcome, { status: 'completed' }> | null
  error: string | null

  /** Start over with an empty chat, e.g. because another folder was opened. */
  reload: () => Promise<void>
  /** Read the lists again. Mastery also changes as days pass. */
  refresh: () => Promise<void>
  newChat: () => void
  openChat: (chatId: string) => Promise<void>
  send: (text: string) => Promise<void>
  stop: () => void
  decideEdit: (accepted: boolean) => void
  /** Resolves to false when it could not be stored. */
  setGlobalPrompt: (text: string) => Promise<boolean>
  addPoint: (title: string) => Promise<void>
  /** Resolves to false when it failed; `error` then says why. */
  retract: (args: RetractArgs) => Promise<boolean>
}

export type ChatStore = StoreApi<ChatState>

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const emptyChat = () => ({ chatId: crypto.randomUUID(), events: [], interrupted: null, error: null })

export function createChatStore(client: ChatClient): ChatStore {
  const store = createStore<ChatState>((set, get) => {
    const refresh = async (): Promise<void> => {
      try {
        const [chats, points] = await Promise.all([client.list(), client.points.list()])
        set({ chats, points })
        // Last, so unreadable evidence does not hide the chats.
        const [mastery, evidence] = await Promise.all([client.points.mastery(), client.evidence.history()])
        set({ mastery, evidence })
      } catch (error) {
        set({ error: messageOf(error) })
      }
    }

    return {
      model: undefined,
      globalPrompt: undefined,
      chats: [],
      points: [],
      mastery: [],
      evidence: { records: [], retractions: [] },
      busyId: null,
      streaming: '',
      edit: null,
      ...emptyChat(),

      reload: async () => {
        set(emptyChat())
        // After a page reload, a turn may still wait for an answer nobody can give.
        await client.stop()
        set({ model: await client.model() })
        if (get().globalPrompt === undefined) set({ globalPrompt: await client.globalPrompt.load() })
        await refresh()
      },

      refresh,

      newChat: () => set(emptyChat()),

      openChat: async (chatId) => {
        set({ ...emptyChat(), chatId })
        try {
          const events = await client.open(chatId)
          // Another chat may have been opened meanwhile, and a running turn
          // may have added events after this history was read.
          if (get().chatId !== chatId) return
          const known = new Set(events.map((event) => event.id))
          set({ events: [...events, ...get().events.filter((event) => !known.has(event.id))] })
        } catch (error) {
          if (get().chatId === chatId) set({ error: messageOf(error) })
        }
      },

      send: async (text) => {
        const { busyId, chatId } = get()
        if (busyId || !text.trim()) return
        set({ busyId: chatId, streaming: '', interrupted: null, error: null })
        const outcome = await client
          .send(chatId, text.trim())
          .catch((error): TurnOutcome => ({ status: 'failed', message: messageOf(error) }))
        set({ busyId: null, edit: null })
        if (get().chatId === chatId && outcome.status !== 'completed') set({ interrupted: outcome })
        await refresh()
      },

      stop: () => void client.stop(),

      decideEdit: (accepted) => {
        const { edit } = get()
        if (!edit) return
        set({ edit: null })
        void client.decideEdit(edit.id, accepted)
      },

      setGlobalPrompt: async (text) => {
        set({ globalPrompt: text })
        try {
          await client.globalPrompt.save(text)
          return true
        } catch (error) {
          console.error('[settings]', error)
          return false
        }
      },

      addPoint: async (title) => {
        try {
          await client.points.create(title)
        } catch (error) {
          set({ error: messageOf(error) })
        }
        await refresh()
      },

      retract: async (args) => {
        set({ error: null })
        let done = true
        try {
          await client.evidence.retract(args)
        } catch (error) {
          set({ error: messageOf(error) })
          done = false
        }
        await refresh()
        return done
      },
    }
  })

  client.subscribe((chatId, update) => {
    const { busyId, streaming, events } = store.getState()
    if (update.type === 'text_delta') {
      if (busyId === chatId) store.setState({ streaming: streaming + update.text })
      return
    }
    if (update.type === 'edit_proposed') {
      if (busyId === chatId) store.setState({ edit: update.edit })
      return
    }
    // The stored message replaces the text that was streaming.
    if (update.event.type === 'assistant_message' && busyId === chatId) store.setState({ streaming: '' })
    if (store.getState().chatId === chatId) store.setState({ events: [...events, update.event] })
  })

  return store
}
