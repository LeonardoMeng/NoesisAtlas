/**
 * `$…$` and `$$…$$` for marked.
 *
 * Dollar signs are everywhere in prose ("$5 and $10"), so the inline rule is
 * deliberately conservative — the same constraints Pandoc uses:
 *
 *   1. no whitespace right after the opening `$`
 *   2. no whitespace right before the closing `$`
 *   3. the closing `$` must not be followed by a digit
 *   4. the span cannot contain a newline
 *   5. `\$` is a literal dollar and never opens a formula
 *
 * Block math is a fenced `$$` line pair, which cannot be confused with prose.
 */

const escapeAttr = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** Index of the closing `$`, or -1 when the span is not a formula. */
function findClose(source: string, start: number): number {
  // `start` points just after the opening `$`.
  if (source[start] === undefined || /\s/.test(source[start])) return -1

  for (let index = start; index < source.length; index += 1) {
    const char = source[index]
    if (char === '\\') {
      index += 1
      continue
    }
    if (char === '\n') return -1
    if (char === '$') {
      if (/\s/.test(source[index - 1] ?? ' ')) return -1
      if (/\d/.test(source[index + 1] ?? '')) return -1
      return index
    }
  }
  return -1
}

export const mathExtension = {
  // The extension name must match the token type, otherwise marked cannot find
  // a renderer for the token.
  name: 'inlineMath',
  level: 'inline' as const,
  start(source: string): number | undefined {
    const index = source.indexOf('$')
    return index < 0 ? undefined : index
  },
  tokenizer(source: string) {
    if (source[0] !== '$' || source[1] === '$') return undefined
    const close = findClose(source, 1)
    if (close < 0) return undefined
    return {
      type: 'inlineMath',
      raw: source.slice(0, close + 1),
      tokens: [],
      latex: source.slice(1, close),
    }
  },
  renderer(token: { latex: string; raw: string }) {
    return `<span data-math-inline="${escapeAttr(token.latex)}"></span>`
  },
}

export const mathBlockExtension = {
  name: 'mathBlock',
  level: 'block' as const,
  start(source: string): number | undefined {
    return source.startsWith('$$') ? 0 : undefined
  },
  tokenizer(source: string) {
    // Both layouts are common: the fenced form written by our own serialiser,
    // and a one-line `$$…$$` pasted straight from a paper or a chat.
    const fenced = /^\$\$[ \t]*\n([\s\S]*?)\n\$\$[ \t]*(?:\n|$)/.exec(source)
    const single = /^\$\$[ \t]*\n?([^\n][^\n]*?)[ \t]*\$\$[ \t]*(?:\n|$)/.exec(source)
    const match = fenced ?? single
    if (!match) return undefined
    return {
      type: 'mathBlock',
      raw: match[0],
      tokens: [],
      latex: match[1],
    }
  },
  renderer(token: { latex: string }) {
    return `<div data-math-block="${escapeAttr(token.latex)}"></div>`
  },
}

export const mathExtensions = [mathExtension, mathBlockExtension]
