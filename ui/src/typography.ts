import { applyTheme, notionLight, type Theme } from './theme'
import type { MessageKey } from './shared/i18n'

/**
 * Page typography presets.
 *
 * The default used to be "small text" because every value was measured from the
 * reference screenshot; that turned out to be uncomfortably small in daily use,
 * so it is now one of three choices with a roomier default.
 */

export type TextPresetId = 'small' | 'default' | 'large'

interface TypePreset {
  body: number
  h1: number
  h2: number
  h3: number
}

export const TEXT_PRESETS: Record<TextPresetId, { labelKey: MessageKey; type: TypePreset }> = {
  small: { labelKey: 'size.small', type: { body: 14, h1: 36, h2: 23, h3: 20 } },
  default: { labelKey: 'size.default', type: { body: 16, h1: 40, h2: 26, h3: 22 } },
  large: { labelKey: 'size.large', type: { body: 18, h1: 44, h2: 29, h3: 25 } },
}

const STORAGE_KEY = 'noesis:textPreset'

export function resolveInitialPreset(): TextPresetId {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored === 'small' || stored === 'default' || stored === 'large') return stored
  return 'default'
}

export function presetTheme(preset: TextPresetId): Theme {
  const type = TEXT_PRESETS[preset].type
  return {
    ...notionLight,
    type: {
      ...notionLight.type,
      bodySize: type.body,
      h1: type.h1,
      h2: type.h2,
      h3: type.h3,
    },
  }
}

export function applyTextPreset(preset: TextPresetId): void {
  applyTheme(presetTheme(preset))
}

export function persistTextPreset(preset: TextPresetId): void {
  try {
    localStorage.setItem(STORAGE_KEY, preset)
  } catch {
    // ignore
  }
}
