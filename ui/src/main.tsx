import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTextPreset } from './typography'
import { fixtureNotes } from './dev/fixture-notes'
import { createMemoryClient } from './dev/memory-client'
import { createAppStore } from './store'
import { AppStoreProvider } from './store-context'
import { App } from './App'
import 'katex/dist/katex.min.css'
import './styles/app.css'
import './styles/editor.css'

const store = createAppStore(createMemoryClient('Test notes', fixtureNotes))

// Theme first, so the first paint already has the right tokens (no flash).
applyTextPreset(store.getState().textPreset)
document.documentElement.lang = store.getState().locale === 'zh' ? 'zh-CN' : 'en'

const container = document.getElementById('root')
if (!container) throw new Error('root element missing')

createRoot(container).render(
  <StrictMode>
    <AppStoreProvider value={store}>
      <App />
    </AppStoreProvider>
  </StrictMode>,
)
