import { marked, type TokenizerAndRendererExtension } from 'marked'
import type { JSONContent } from '@tiptap/core'

import { mathExtensions } from './mathMarkdown'

marked.setOptions({ gfm: true, breaks: false })
/** `==text==`. A tokenizer, so code spans and code blocks keep their `==`. */
const highlightExtension: TokenizerAndRendererExtension = {
  name: 'highlight',
  level: 'inline',
  start: (source) => source.indexOf('=='),
  tokenizer(source) {
    const match = /^==([^=<>]+)==/.exec(source)
    if (!match) return undefined
    return { type: 'highlight', raw: match[0], tokens: this.lexer.inlineTokens(match[1] ?? '') }
  },
  renderer(token) {
    return `<mark>${this.parser.parseInline(token.tokens ?? [])}</mark>`
  },
}

marked.use({ extensions: [...mathExtensions, highlightExtension] })

/**
 * Markdown → HTML for TipTap's parser.
 *
 * `marked` produces standard GFM; TipTap's task list expects its own
 * `data-type` attributes, so the HTML is normalised through the DOM.
 */
export function markdownToHtml(markdown: string): string {
  // `marked` ends every code block with a newline that is not in the source;
  // keeping it would add a blank line to the block on every save.
  const html = marked.parse(markdown, { async: false }).replace(/\n<\/code><\/pre>/g, '</code></pre>')
  if (typeof DOMParser === 'undefined') return html

  const parsed = new DOMParser().parseFromString(html, 'text/html')

  // Images are block nodes, so one sitting inside a paragraph would be dropped
  // by the schema. Split such paragraphs: text before, the image, text after.
  for (const paragraph of Array.from(parsed.body.querySelectorAll('p'))) {
    if (!paragraph.querySelector('img')) continue
    const parent = paragraph.parentNode
    if (!parent) continue

    const segments: HTMLElement[] = []
    let current = parsed.createElement('p')
    const flush = (): void => {
      if (current.childNodes.length > 0) segments.push(current)
      current = parsed.createElement('p')
    }

    for (const node of Array.from(paragraph.childNodes)) {
      const image = node.nodeType === Node.ELEMENT_NODE
        ? (node as Element).matches('img')
          ? (node as Element)
          : (node as Element).querySelector('img')
        : null

      if (!image) {
        current.appendChild(node.cloneNode(true))
        continue
      }

      // Text on either side of the image becomes its own paragraph.
      flush()
      const block = image.cloneNode(true) as Element
      block.setAttribute('data-block-image', '')
      segments.push(block as unknown as HTMLElement)
    }
    flush()

    for (const segment of segments) parent.insertBefore(segment, paragraph)
    paragraph.remove()
  }

  // `## 📄 [Title](Page.md)` becomes a single inline atom, so the title can no
  // longer be half-edited into a broken link.
  for (const heading of Array.from(parsed.body.querySelectorAll('h1,h2,h3,h4,h5,h6'))) {
    const first = heading.firstChild
    const link = heading.querySelector('a')
    if (!first || !link || first.nodeType !== Node.TEXT_NODE) continue
    if ((first.textContent ?? '').trim() !== '📄') continue
    const href = link.getAttribute('href') ?? ''
    if (!href.toLowerCase().endsWith('.md')) continue
    const span = parsed.createElement('span')
    span.setAttribute('data-page-link', '')
    span.setAttribute('data-rel-path', href)
    span.setAttribute('data-title', link.textContent ?? '')
    heading.replaceChild(span, first)
    link.remove()
  }

  // `<!-- ^id -->` belongs to the block before it; `<!-- @id -->` marks the
  // block after it as an annotation anchored to that id.
  for (const node of Array.from(parsed.body.childNodes)) {
    if (node.nodeType !== Node.COMMENT_NODE) continue
    const comment = node as unknown as ChildNode & {
      previousElementSibling: Element | null
      nextElementSibling: Element | null
    }
    const text = (node.textContent ?? '').trim()
    const idMatch = /^\^([a-z0-9]+)$/.exec(text)
    if (idMatch) {
      const target = comment.previousElementSibling
      if (target) target.setAttribute('data-bid', idMatch[1]!)
      node.remove()
      continue
    }
    const anchorMatch = /^@([a-z0-9]+)$/.exec(text)
    if (anchorMatch) {
      const target = comment.nextElementSibling
      if (target) target.setAttribute('data-anchor', anchorMatch[1]!)
      node.remove()
    }
  }

  // GitHub alerts → callout blocks.
  for (const quote of Array.from(parsed.querySelectorAll('blockquote'))) {
    const first = quote.querySelector('p')
    const marker = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i.exec(first?.textContent ?? '')
    if (!first || !marker) continue
    const tone = marker[1]!.toLowerCase() === 'caution' ? 'warning' : marker[1]!.toLowerCase()
    const title = first.textContent.replace(marker[0], '').trim()
    const anchor = quote.getAttribute('data-anchor')
    const box = parsed.createElement('div')

    if (anchor) {
      // Annotation: the first line of the marker paragraph is the title; any
      // further lines (marked keeps soft breaks inside one paragraph) are the
      // body, together with the following paragraphs.
      box.setAttribute('data-annotation', '')
      box.setAttribute('data-anchor', anchor)
      const lines = title.split('\n')
      box.setAttribute('data-title', lines[0]!.trim() || '解析')

      const inlineBody = lines.slice(1).join('\n').trim()
      if (inlineBody) {
        const paragraph = parsed.createElement('p')
        paragraph.textContent = inlineBody
        box.appendChild(paragraph)
      }

      for (const child of Array.from(quote.children)) {
        if (child === first) continue
        box.appendChild(child.cloneNode(true))
      }
    } else {
      box.setAttribute('data-callout', '')
      box.setAttribute('data-tone', tone)
      box.setAttribute('data-emoji', tone === 'note' ? '💡' : tone === 'tip' ? '✅' : tone === 'important' ? '📌' : '⚠️')
      first.textContent = title
      while (first.firstChild) box.appendChild(first.firstChild)
      const rest = Array.from(quote.children).filter((child) => child !== first)
      for (const child of rest) {
        const wrapper = parsed.createElement('p')
        wrapper.textContent = child.textContent
        box.appendChild(wrapper)
      }
    }

    quote.replaceWith(box)
  }
  for (const input of Array.from(parsed.querySelectorAll('li > input[type="checkbox"]'))) {
    const item = input.parentElement
    const list = item?.parentElement
    if (!item || !list || list.tagName !== 'UL') continue
    list.setAttribute('data-type', 'taskList')
    item.setAttribute('data-type', 'taskItem')
    item.setAttribute('data-checked', String((input as HTMLInputElement).checked))
    input.remove()
  }
  return parsed.body.innerHTML
}

// ------------------------------------------------------------ serialisation

const ESCAPE_RE = /([\\`])/g

function escapeText(text: string): string {
  return text.replace(ESCAPE_RE, '\\$1')
}

function applyMarks(text: string, marks: NonNullable<JSONContent['marks']>): string {
  const has = (type: string) => marks.some((mark) => mark.type === type)
  if (has('code')) return `\`${text}\``

  let out = text

  const styling = marks.find((mark) => mark.type === 'styling')
  if (styling) {
    const color = styling.attrs?.color ? String(styling.attrs.color) : ''
    const background = styling.attrs?.background ? String(styling.attrs.background) : ''
    const style = [
      color ? `color: ${color}` : '',
      background ? `background-color: ${background}` : '',
    ]
      .filter(Boolean)
      .join('; ')
    if (style) out = `<span style="${style}">${out}</span>`
  }

  if (has('bold')) out = `**${out}**`
  if (has('italic')) out = `*${out}*`
  if (has('strike')) out = `~~${out}~~`
  if (has('underline')) out = `<u>${out}</u>`
  if (has('highlight')) out = `==${out}==`

  const link = marks.find((mark) => mark.type === 'link')
  if (link?.attrs?.href) {
    const href = String(link.attrs.href)
    // CommonMark requires <…> around destinations containing spaces.
    const destination = /[\s()<>]/.test(href) ? `<${href}>` : href
    out = `[${out}](${destination})`
  }
  return out
}

function inlineToMarkdown(nodes: JSONContent[] | undefined): string {
  if (!nodes) return ''
  return nodes
    .map((node) => {
      if (node.type === 'text') {
        const text = escapeText(node.text ?? '')
        return node.marks?.length ? applyMarks(text, node.marks) : text
      }
      if (node.type === 'hardBreak') return '  \n'
      if (node.type === 'pageLink') {
        const href = String(node.attrs?.relPath ?? '')
        const destination = /[\s()<>]/.test(href) ? `<${href}>` : href
        return `📄 [${String(node.attrs?.title ?? '')}](${destination})`
      }
      if (node.type === 'inlineMath') return `$${String(node.attrs?.latex ?? '')}$`
      if (node.type === 'image') {
        return `![${String(node.attrs?.alt ?? '')}](${String(node.attrs?.src ?? '')})`
      }
      return ''
    })
    .join('')
}

/**
 * A block inside a blockquote.
 *
 * Display maths is written on one line there: the fenced form would be split
 * across quoted lines and come back as plain text.
 */
function quotedBlock(node: JSONContent, depth: number): string {
  if (node.type === 'mathBlock') return `$$${String(node.attrs?.latex ?? '')}$$`
  return blockToMarkdown(node, depth)
}

function indentLines(text: string, prefix: string): string {
  return text
    .split('\n')
    .map((line) => (line.length > 0 ? prefix + line : line))
    .join('\n')
}

function listToMarkdown(node: JSONContent, ordered: boolean, depth: number): string {
  const items = node.content ?? []
  const pad = '  '.repeat(depth)
  return items
    .map((item, index) => {
      const children = item.content ?? []
      const isTask = item.type === 'taskItem'
      const marker = isTask
        ? `- [${item.attrs?.checked ? 'x' : ' '}] `
        : ordered
          ? `${index + 1}. `
          : '- '

      const blocks: string[] = []
      let nested = ''
      for (const child of children) {
        if (child.type === 'paragraph') {
          blocks.push(inlineToMarkdown(child.content))
        } else if (child.type === 'bulletList') {
          nested += `\n${listToMarkdown(child, false, depth + 1)}`
        } else if (child.type === 'orderedList') {
          nested += `\n${listToMarkdown(child, true, depth + 1)}`
        } else if (child.type === 'taskList') {
          nested += `\n${listToMarkdown(child, false, depth + 1)}`
        } else {
          blocks.push(blockToMarkdown(child, depth + 1))
        }
      }
      const body = blocks.join('\n\n')
      const lines = body.split('\n')
      const head = `${pad}${marker}${lines[0] ?? ''}`
      const rest = lines.slice(1).map((line) => (line ? `${pad}     ${line}` : line))
      return [head, ...rest].join('\n') + nested
    })
    .join('\n')
}

function tableToMarkdown(node: JSONContent): string {
  const rows = (node.content ?? []).map((row) =>
    (row.content ?? []).map((cell) => {
      const first = cell.content?.[0]
      const text = inlineToMarkdown(first?.content).replace(/\|/g, '\\|')
      return text || ' '
    }),
  )
  if (rows.length === 0) return ''
  const width = Math.max(...rows.map((row) => row.length))
  const pad = (row: string[]) => Array.from({ length: width }, (_, i) => row[i] ?? ' ')
  const header = pad(rows[0]!)
  const separator = header.map(() => '---')
  const body = rows.slice(1).map(pad)
  return [header, separator, ...body].map((row) => `| ${row.join(' | ')} |`).join('\n')
}

function blockToMarkdown(node: JSONContent, depth = 0): string {
  switch (node.type) {
    case 'paragraph':
      return inlineToMarkdown(node.content)
    case 'heading': {
      const level = Number(node.attrs?.level ?? 1)
      return `${'#'.repeat(level)} ${inlineToMarkdown(node.content)}`
    }
    case 'bulletList':
      return listToMarkdown(node, false, depth)
    case 'orderedList':
      return listToMarkdown(node, true, depth)
    case 'taskList':
      return listToMarkdown(node, false, depth)
    case 'blockquote': {
      const inner = (node.content ?? []).map((child) => blockToMarkdown(child, depth)).join('\n\n')
      return indentLines(inner, '> ')
    }
    case 'codeBlock': {
      const language = String(node.attrs?.language ?? '')
      const code = (node.content ?? []).map((child) => child.text ?? '').join('')
      return `\`\`\`${language}\n${code}\n\`\`\``
    }
    case 'horizontalRule':
      return '---'
    case 'table':
      return tableToMarkdown(node)
    case 'callout': {
      const tone = String(node.attrs?.tone ?? 'note').toUpperCase()
      const inner = (node.content ?? []).map((child) => quotedBlock(child, depth)).join('\n')
      return `> [!${tone}]\n${inner.split('\n').map((line) => `> ${line}`.trimEnd()).join('\n')}`
    }
    case 'annotation': {
      const title = String(node.attrs?.title ?? '解析')
      const anchor = node.attrs?.anchor ? String(node.attrs.anchor) : ''
      const inner = (node.content ?? []).map((child) => quotedBlock(child, depth)).join('\n')
      const quote = `> [!NOTE] ${title}\n${inner
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n')}`
      return anchor ? `<!-- @${anchor} -->\n\n${quote}` : quote
    }
    case 'mathBlock':
      return `$$\n${String(node.attrs?.latex ?? '')}\n$$`
    case 'image':
      return `![${String(node.attrs?.alt ?? '')}](${String(node.attrs?.src ?? '')})`
    default:
      return inlineToMarkdown(node.content)
  }
}

/** ProseMirror document → Markdown. Walks our own tree; no HTML round-trip. */
export function docToMarkdown(doc: JSONContent): string {
  const blocks = (doc.content ?? [])
    .map((node) => {
      const body = blockToMarkdown(node)
      const bid = node.attrs?.bid ? String(node.attrs.bid) : ''
      return bid ? `${body}\n\n<!-- ^${bid} -->` : body
    })
    .filter((block) => block.trim().length > 0)
  return `${blocks.join('\n\n')}\n`
}
