import katex from 'katex'
import { Marked, type Tokens } from 'marked'
import { lowlight } from '../editor/highlight'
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

type HighlightNode = ReturnType<typeof lowlight.highlight>['children'][number]

const highlighted = (node: HighlightNode): string => {
  if (node.type === 'text') return escape(node.value)
  if (node.type !== 'element') return ''
  const classes = node.properties.className
  const names = Array.isArray(classes) ? classes.join(' ') : ''
  return `<span class="${escape(names)}">${node.children.map(highlighted).join('')}</span>`
}

const code = (text: string, language: string): string =>
  lowlight.registered(language)
    ? lowlight.highlight(language, text).children.map(highlighted).join('')
    : escape(text)

/** True while a ``` block has been opened and not closed. */
export function inCodeBlock(text: string): boolean {
  let open = ''
  for (const line of text.split('\n')) {
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line)
    const [, marks = '', rest = ''] = fence ?? []
    if (!marks) continue
    if (!open) open = marks.startsWith('`') && rest.includes('`') ? '' : marks
    else if (marks.startsWith(open) && !rest.trim()) open = ''
  }
  return open !== ''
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
 * Markdown → HTML for messages.
 *
 * Model output is untrusted, so raw HTML in it is shown as text and images
 * become their alt text. Links keep only http(s), mailto, and notes that
 * exist; a note link carries its path in `data-note`. Code blocks get a
 * `data-copy` button, which the page that shows them handles.
 */
export function createMessageRenderer(
  isNote: (relPath: string) => boolean,
  copyLabel: string,
): (text: string) => string {
  const marked = new Marked({ gfm: true, breaks: true })
  marked.use({
    extensions: [
      { ...mathExtension, renderer: (token) => math((token as unknown as { latex: string }).latex, false) },
      { ...mathBlockExtension, renderer: (token) => math((token as unknown as { latex: string }).latex, true) },
    ],
    renderer: {
      html: (token: Tokens.HTML | Tokens.Tag) => escape(token.text),
      code(token: Tokens.Code) {
        const language = token.lang?.trim().split(/\s+/)[0] ?? ''
        return (
          `<div class="chatmd__code"><div class="chatmd__codebar"><span>${escape(language)}</span>` +
          `<button type="button" data-copy>${escape(copyLabel)}</button></div>` +
          `<pre><code>${code(token.text, language.toLowerCase())}</code></pre></div>\n`
        )
      },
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
