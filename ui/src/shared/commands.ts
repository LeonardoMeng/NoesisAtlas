/**
 * Command registry — the single source of truth for menus, shortcuts and the
 * settings dialog.
 */

import type { MessageKey } from './i18n'
import { STYLE_PRESETS, styleCommandId } from './styles'

export interface CommandDef {
  id: string
  /** Message key; the label itself is resolved per locale. */
  labelKey: MessageKey
  group: 'file' | 'view' | 'app'
  /** Electron accelerator syntax; empty string means unbound. */
  accelerator: string
  /** Changes a note, so it is unavailable in a read-only workspace. */
  writes?: boolean
}

export const STYLE_COMMANDS: CommandDef[] = STYLE_PRESETS.map((preset) => ({
  id: styleCommandId(preset.id),
  labelKey: preset.labelKey,
  group: 'app',
  accelerator: preset.accelerator,
  writes: true,
}))

export const COMMANDS: CommandDef[] = [
  { id: 'new-page', labelKey: 'command.newPage', group: 'file', accelerator: 'CmdOrCtrl+N', writes: true },
  { id: 'new-subpage', labelKey: 'command.newSubpage', group: 'file', accelerator: 'CmdOrCtrl+Shift+N', writes: true },
  { id: 'new-tab', labelKey: 'command.newTab', group: 'file', accelerator: 'CmdOrCtrl+T', writes: true },
  { id: 'close-tab', labelKey: 'command.closeTab', group: 'file', accelerator: 'CmdOrCtrl+W' },
  { id: 'open-workspace', labelKey: 'command.openWorkspace', group: 'file', accelerator: 'CmdOrCtrl+O' },
  { id: 'search', labelKey: 'command.search', group: 'view', accelerator: 'CmdOrCtrl+K' },
  { id: 'toggle-sidebar', labelKey: 'command.toggleSidebar', group: 'view', accelerator: 'CmdOrCtrl+\\' },
  { id: 'toggle-outline', labelKey: 'command.toggleOutline', group: 'view', accelerator: 'CmdOrCtrl+Shift+O' },
  {
    id: 'toggle-rail',
    labelKey: 'command.toggleRail',
    group: 'view',
    accelerator: 'CmdOrCtrl+Shift+R',
  },
  {
    id: 'insert-annotation',
    labelKey: 'command.insertAnnotation',
    group: 'app',
    accelerator: 'CmdOrCtrl+Shift+M',
    writes: true,
  },
  { id: 'settings', labelKey: 'command.settings', group: 'app', accelerator: 'CmdOrCtrl+,' },
]

// Inline text styles double as commands so they show up in the shortcut settings.
COMMANDS.push(...STYLE_COMMANDS)

export function availableCommands(readOnly: boolean): CommandDef[] {
  return readOnly ? COMMANDS.filter((command) => !command.writes) : COMMANDS
}

export type Keymap = Record<string, string>

export const DEFAULT_KEYMAP: Keymap = Object.fromEntries(
  COMMANDS.map((command) => [command.id, command.accelerator]),
)

export function keymapWithDefaults(overrides: Keymap | null | undefined): Keymap {
  return { ...DEFAULT_KEYMAP, ...(overrides ?? {}) }
}

const MAC_MODIFIERS: Record<string, string> = {
  CmdOrCtrl: '⌘',
  Cmd: '⌘',
  Meta: '⌘',
  Ctrl: '⌃',
  Alt: '⌥',
  Shift: '⇧',
}

/** "CmdOrCtrl+Shift+N" → "⌘⇧N" (macOS ordering). */
export function formatAccelerator(accelerator: string): string {
  if (!accelerator) return '未绑定'
  const parts = accelerator.split('+').map((part) => part.trim())
  const key = parts.pop() ?? ''
  const modifiers = parts.map((part) => MAC_MODIFIERS[part] ?? part).join('')
  return `${modifiers}${key.length === 1 ? key.toUpperCase() : key}`
}

/** Structural subset of KeyboardEvent so this file also type-checks in main. */
export interface KeyEventLike {
  key: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}

export function matchesAccelerator(accelerator: string, event: KeyEventLike): boolean {
  if (!accelerator) return false
  const parts = accelerator.split('+').map((part) => part.trim())
  const key = parts.pop()
  if (!key) return false

  const wantsMeta = parts.includes('CmdOrCtrl') || parts.includes('Cmd') || parts.includes('Meta')
  const wantsCtrl = parts.includes('Ctrl')
  const wantsShift = parts.includes('Shift')
  const wantsAlt = parts.includes('Alt')

  if (wantsShift !== event.shiftKey) return false
  if (wantsAlt !== event.altKey) return false
  if (wantsMeta && !event.metaKey) return false
  if (wantsCtrl && !event.ctrlKey) return false
  if (!wantsMeta && !wantsCtrl && (event.metaKey || event.ctrlKey)) return false

  const pressed = event.key.length === 1 ? event.key.toLowerCase() : event.key
  return pressed === (key.length === 1 ? key.toLowerCase() : key)
}

/** Turn a keydown into an accelerator string (for the rebinding UI). */
export function acceleratorFromEvent(event: KeyEventLike): string | null {
  const key = event.key
  if (key === 'Meta' || key === 'Control' || key === 'Alt' || key === 'Shift') return null
  if (key === 'Escape') return null

  const parts: string[] = []
  if (event.metaKey) parts.push('CmdOrCtrl')
  else if (event.ctrlKey) parts.push('Ctrl')
  if (event.altKey) parts.push('Alt')
  if (event.shiftKey) parts.push('Shift')

  const normalized = key.length === 1 ? key.toUpperCase() : key
  if (!/^[A-Z0-9]$/.test(normalized)) {
    // Keep only keys we can round-trip through Electron accelerators.
    if (!['\\', ',', '.', '/', '-', '=', '[', ']', ';', "'", '`'].includes(normalized)) return null
  }
  parts.push(normalized)
  return parts.join('+')
}
