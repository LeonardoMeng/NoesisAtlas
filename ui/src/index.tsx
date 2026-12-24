import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import type { ChatClient } from './chat/client'
import { ChatStoreProvider } from './chat/context'
import { createChatStore } from './chat/store'
import type { DesktopShell } from './desktop-shell'
import type { DocumentClient } from './documents'
import { createAppStore } from './store'
import { AppStoreProvider } from './store-context'
import { applyTextPreset } from './typography'
import 'katex/dist/katex.min.css'
import './styles/app.css'
import './styles/editor.css'

/** What a platform provides. Without `chat` the UI only shows notes. */
export interface Platform {
  documents: DocumentClient
  chat?: ChatClient
  shell?: DesktopShell
}

/** Starts the UI in `#root`. Every platform's entry point calls this. */
export function mountApp({ documents, chat, shell }: Platform): void {
  const store = createAppStore(documents, chat ? 'home' : 'notes')
  const chatStore = chat ? createChatStore(chat) : null

  // Theme first, so the first paint already has the right tokens (no flash).
  applyTextPreset(store.getState().textPreset)
  document.documentElement.lang = store.getState().locale === 'zh' ? 'zh-CN' : 'en'

  const container = document.getElementById('root')
  if (!container) throw new Error('root element missing')

  createRoot(container).render(
    <StrictMode>
      <AppStoreProvider value={store}>
        <ChatStoreProvider value={chatStore}>
          <App shell={shell} />
        </ChatStoreProvider>
      </AppStoreProvider>
    </StrictMode>,
  )
}
