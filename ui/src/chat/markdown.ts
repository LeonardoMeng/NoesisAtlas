import katex from 'katex'
import { Marked, type Tokens } from 'marked'
import { mathBlockExtension, mathExtension } from '../editor/mathMarkdown'

const escape = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const math = (latex: string, displayMode: boolean): string => {
  try {
    return katex.renderToString(latex, { displayMode, throwOnError: true, strict: false })
  } catch {
    return `<code>${escape(displayMode ? `$$${latex}$$` : `$${latex}$`)}</code>`
  }
}

/** The workspace path a link points at. */
function notePath(href: string): string {
  try {
    return decodeURIComponent(href).replace(/^\.?\//, '')
  } catch {
    return href
  }
}

/**
 * Markdown → HTML for replies.
 *
 * Model output is untrusted, so raw HTML in it is shown as text and images
 * become their alt text. Links keep only http(s), mailto, and notes that
 * exist; a note link carries its path in `data-note`.
 */
export function createReplyRenderer(isNote: (relPath: string) => boolean): (text: string) => string {
  const marked = new Marked({ gfm: true, breaks: true })
  marked.use({
    extensions: [
      { ...mathExtension, renderer: (token) => math((token as unknown as { latex: string }).latex, false) },
      { ...mathBlockExtension, renderer: (token) => math((token as unknown as { latex: string }).latex, true) },
    ],
    renderer: {
      html: (token: Tokens.HTML | Tokens.Tag) => escape(token.text),
      image: (token: Tokens.Image) => escape(token.text || token.href),
      link(token: Tokens.Link) {
        const label = this.parser.parseInline(token.tokens)
        if (/^(https?:|mailto:)/i.test(token.href)) {
          return `<a href="${escape(token.href)}" target="_blank" rel="noreferrer">${label}</a>`
        }
        const path = notePath(token.href)
        return isNote(path) ? `<a href="#" data-note="${escape(path)}">${label}</a>` : label
      },
    },
  })
  return (text) => marked.parse(text, { async: false })
}
