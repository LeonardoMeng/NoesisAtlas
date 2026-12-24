import { Editor } from '@tiptap/core'
import { describe, expect, it } from 'vitest'
import { fixtureNotes } from '../src/dev/fixture-notes'
import { createMemoryClient } from '../src/dev/memory-client'
import { createEditorExtensions } from '../src/editor/extensions'
import { docToMarkdown, markdownToHtml } from '../src/editor/markdown'
import { parseDocument } from '../src/notes'
import { createAppStore } from '../src/store'

const extensions = createEditorExtensions(createAppStore(createMemoryClient('Notes', {})))

function save(markdown: string): string {
  const editor = new Editor({ extensions, content: markdownToHtml(markdown) })
  const result = docToMarkdown(editor.getJSON())
  editor.destroy()
  return result
}

/** `](<a b.md>)` and `](a%20b.md)` are the same link. */
const encodeLinks = (markdown: string): string =>
  markdown.replace(/\]\(<([^>]*)>\)/g, (_, target: string) => `](${encodeURI(target)})`)

describe('markdown round trip', () => {
  it('keeps == inside code blocks and code spans', () => {
    const source = 'Is `a == b && b == c` true?\n\n```rust\nassert!(a == b && b == c);\n```\n'
    expect(save(source)).toBe(source)
  })

  it('still reads ==text== as a highlight', () => {
    expect(markdownToHtml('a ==**b** c== d')).toContain('<mark><strong>b</strong> c</mark>')
    expect(save('a ==b== c')).toBe('a ==b== c\n')
  })

  it('does not add blank lines to a code block', () => {
    const source = '```python\nx = 1\n\nprint(x)\n```\n'
    expect(save(save(source))).toBe(source)
  })

  it.each(Object.keys(fixtureNotes))('leaves %s unchanged', (path) => {
    const { body } = parseDocument(fixtureNotes[path]!)
    expect(encodeLinks(save(body)).trim()).toBe(encodeLinks(body).trim())
  })
})
