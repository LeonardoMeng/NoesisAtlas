import { en, type MessageKey } from './en'
import { zh } from './zh'

export type { MessageKey }
export type Locale = 'en' | 'zh'

export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'en', label: 'English' },
  { id: 'zh', label: '中文' },
]

export const DEFAULT_LOCALE: Locale = 'en'

const DICTIONARIES: Record<Locale, Record<MessageKey, string>> = { en, zh }

export type Vars = Record<string, string | number>

/**
 * Look up a message. Falls back to English and then to the key itself, so a
 * missing translation degrades instead of crashing.
 */
export function translate(locale: Locale, key: MessageKey, vars?: Vars): string {
  const table = DICTIONARIES[locale] ?? DICTIONARIES[DEFAULT_LOCALE]
  const template = table[key] ?? en[key] ?? key
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    vars[name] === undefined ? match : String(vars[name]),
  )
}

export function isLocale(value: unknown): value is Locale {
  return value === 'en' || value === 'zh'
}

/** Relative "edited …" label, localised. */
export function formatEdited(locale: Locale, mtime: number, now = Date.now()): string {
  const diff = Math.max(0, now - mtime)
  const minute = 60_000
  if (diff < minute) return translate(locale, 'page.editedJustNow')
  if (diff < 60 * minute) {
    return translate(locale, 'page.editedMinutes', { n: Math.floor(diff / minute) })
  }
  if (diff < 24 * 60 * minute) {
    return translate(locale, 'page.editedHours', { n: Math.floor(diff / (60 * minute)) })
  }
  return translate(locale, 'page.editedDays', { n: Math.floor(diff / (24 * 60 * minute)) })
}

const intlLocale = (locale: Locale): string => (locale === 'zh' ? 'zh-CN' : 'en-GB')

/** A calendar day; the year only when it is not this one. */
export function formatDay(locale: Locale, date: Date, now: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
    month: 'long',
    day: 'numeric',
  }).format(date)
}

export function formatTime(locale: Locale, date: Date): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date)
}

/** Short date for the history panel; uses Intl so both locales read naturally. */
export function formatDateTime(locale: Locale, ts: number): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(ts))
}
