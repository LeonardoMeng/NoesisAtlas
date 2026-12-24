import { createContext, useContext } from 'react'
import { useStore } from 'zustand'
import type { ChatState, ChatStore } from './store'

const ChatContext = createContext<ChatStore | null>(null)

export const ChatStoreProvider = ChatContext.Provider

/** Null on a platform that has no chat. */
export const useChatStore = (): ChatStore | null => useContext(ChatContext)

export function useChat<T>(selector: (state: ChatState) => T): T {
  const store = useChatStore()
  if (!store) throw new Error('ChatStoreProvider is missing')
  return useStore(store, selector)
}
