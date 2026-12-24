import './dev/install-memory-api'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { applyTextPreset, resolveInitialPreset } from './typography'
import { useApp } from './store'
import { App } from './App'
import 'katex/dist/katex.min.css'
import './styles/app.css'
import './styles/editor.css'

// Theme first, so the first paint already has the right tokens (no flash).
applyTextPreset(resolveInitialPreset())
document.documentElement.lang = useApp.getState().locale === 'zh' ? 'zh-CN' : 'en'

const container = document.getElementById('root')
if (!container) throw new Error('root element missing')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
