import { createContext, useContext } from 'react'
import { useStore } from 'zustand'
import type { AppState, AppStore } from './store'

const StoreContext = createContext<AppStore | null>(null)

export const AppStoreProvider = StoreContext.Provider

/** The store itself, for event handlers and code outside React. */
export function useAppStore(): AppStore {
  const store = useContext(StoreContext)
  if (!store) throw new Error('AppStoreProvider is missing')
  return store
}

export function useApp<T>(selector: (state: AppState) => T): T {
  return useStore(useAppStore(), selector)
}
