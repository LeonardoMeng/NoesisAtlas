import type { JSX } from 'react'

const CONTEXT_LINES = 2

export interface DiffLine {
  kind: 'same' | 'removed' | 'added'
  text: string
}

/** The lines that differ, with a little of what both texts share around them. */
export function diffLines(oldText: string, newText: string): DiffLine[] {
  const before = oldText ? oldText.split('\n') : []
  const after = newText ? newText.split('\n') : []
  const shared = Math.min(before.length, after.length)
  let start = 0
  while (start < shared && before[start] === after[start]) start++
  let end = 0
  while (end < shared - start && before.at(-1 - end) === after.at(-1 - end)) end++

  const lines = (kind: DiffLine['kind'], texts: string[]): DiffLine[] => texts.map((text) => ({ kind, text }))
  return [
    ...lines('same', before.slice(Math.max(0, start - CONTEXT_LINES), start)),
    ...lines('removed', before.slice(start, before.length - end)),
    ...lines('added', after.slice(start, after.length - end)),
    ...lines('same', before.slice(before.length - end).slice(0, CONTEXT_LINES)),
  ]
}

const SIGNS = { same: ' ', removed: '−', added: '+' }

export function NoteDiff({ oldText, newText }: { oldText: string; newText: string }): JSX.Element {
  return (
    <div className="notediff">
      {diffLines(oldText, newText).map(({ kind, text }, index) => (
        <div key={index} className={`notediff__line is-${kind}`}>
          <span className="notediff__sign">{SIGNS[kind]}</span>
          <span>{text}</span>
        </div>
      ))}
    </div>
  )
}
