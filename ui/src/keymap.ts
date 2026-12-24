import { DEFAULT_KEYMAP, keymapWithDefaults, type Keymap } from './shared/commands'

const STORAGE_KEY = 'noesis:keymap'

export function loadKeymap(): Keymap {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return keymapWithDefaults(raw ? (JSON.parse(raw) as Keymap) : null)
  } catch {
    return keymapWithDefaults(null)
  }
}

export function persistKeymap(keymap: Keymap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(keymap))
  } catch {
    // quota / private mode — shortcuts still work for this session
  }
  void window.api.app.setKeymap(keymap)
}

export function defaultKeymap(): Keymap {
  return keymapWithDefaults(DEFAULT_KEYMAP)
}

/** Returns the command id already using this accelerator, if any. */
export function findConflict(keymap: Keymap, exceptId: string, accelerator: string): string | null {
  for (const [id, value] of Object.entries(keymap)) {
    if (id !== exceptId && value === accelerator) return id
  }
  return null
}
