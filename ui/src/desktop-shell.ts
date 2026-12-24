import type { Keymap } from './shared/commands'
import type { Locale } from './shared/i18n'

/** The native window and menu around the UI. Absent in a plain browser. */
export interface DesktopShell {
  /** Keep the menu's labels in step with the UI. */
  setKeymap(keymap: Keymap): void
  setLocale(locale: Locale): void
  onLocale(callback: (locale: Locale) => void): () => void
  onFullscreen(callback: (fullscreen: boolean) => void): () => void
  onCommand(callback: (id: string) => void): () => void
}
