import type { UiApi } from './api'

declare global {
  interface Window {
    api: UiApi
  }
}
