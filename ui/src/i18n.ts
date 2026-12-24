import { useMemo } from 'react'
import { translate, type MessageKey, type Vars } from './shared/i18n'
import { useApp } from './store-context'

export type Translate = (key: MessageKey, vars?: Vars) => string

/** Bound translator for the current UI language. */
export function useT(): Translate {
  const locale = useApp((state) => state.locale)
  return useMemo(() => (key: MessageKey, vars?: Vars) => translate(locale, key, vars), [locale])
}
