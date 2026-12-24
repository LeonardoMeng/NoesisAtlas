import type { MessageKey } from './i18n'

/**
 * Inline text styles that can be applied to a selection with one shortcut.
 *
 * The colours are stored in the Markdown itself (`<span style="…">`), so they
 * are plain data rather than theme tokens: a note must look the same when read
 * outside this app.
 */
export interface StylePreset {
  id: string
  labelKey: MessageKey
  color: string | null
  background: string | null
  bold: boolean
  /** Default shortcut; rebindable in Settings → Keyboard. */
  accelerator: string
}

export const STYLE_PRESETS: StylePreset[] = [
  {
    id: 'mark',
    labelKey: 'style.mark',
    color: '#E03E3E',
    background: '#FAEE69',
    bold: true,
    accelerator: 'CmdOrCtrl+Shift+1',
  },
  {
    id: 'note',
    labelKey: 'style.note',
    color: '#337EA9',
    background: '#DDEBF1',
    bold: false,
    accelerator: 'CmdOrCtrl+Shift+2',
  },
  {
    id: 'done',
    labelKey: 'style.done',
    color: '#448361',
    background: '#DBEDDB',
    bold: false,
    accelerator: 'CmdOrCtrl+Shift+3',
  },
  {
    id: 'muted',
    labelKey: 'style.muted',
    color: '#787774',
    background: null,
    bold: false,
    accelerator: 'CmdOrCtrl+Shift+4',
  },
]

export const STYLE_COMMAND_PREFIX = 'style:'

export const styleCommandId = (id: string): string => `${STYLE_COMMAND_PREFIX}${id}`

export function findStylePreset(id: string): StylePreset | undefined {
  return STYLE_PRESETS.find((preset) => preset.id === id)
}
