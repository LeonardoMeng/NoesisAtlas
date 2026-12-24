import type { Editor } from '@tiptap/react'
import { findStylePreset, type StylePreset } from '../shared/styles'
import { newBlockId } from './BlockId'

/** The editor of the page that is currently open (null when none is mounted). */
let current: Editor | null = null

export function setCurrentEditor(editor: Editor | null): void {
  current = editor
}

export function getCurrentEditor(): Editor | null {
  return current
}

/**
 * Apply (or toggle off) a preset on the current selection.
 * Returns false when there is no editor or the selection is empty.
 */
export function applyStylePreset(id: string): boolean {
  const preset = findStylePreset(id)
  const editor = current
  if (!preset || !editor) return false

  const { from, to, empty } = editor.state.selection
  if (empty) return false

  void from
  void to

  const active = editor.isActive('styling', {
    color: preset.color,
    background: preset.background,
  })

  if (active) {
    editor.chain().focus().unsetStyling().run()
    if (preset.bold) editor.chain().focus().unsetBold().run()
    return true
  }

  editor
    .chain()
    .focus()
    .setStyling({ color: preset.color, background: preset.background })
    .run()
  if (preset.bold) editor.chain().focus().setBold().run()
  return true
}

export function describePreset(preset: StylePreset): string {
  return preset.id
}

/**
 * Insert an annotation under the block the caret is in, assigning a block id
 * on first use so the note can be referenced later.
 */
export function insertAnnotationAtCursor(editor: Editor | null): boolean {
  if (!editor) return false
  const { $from } = editor.state.selection
  if ($from.depth < 1) return false

  const block = $from.node(1)
  if (block.type.name === 'annotation') return false

  let bid = block.attrs?.bid ? String(block.attrs.bid) : ''
  if (!bid) {
    bid = newBlockId()
    const pos = $from.before(1)
    editor
      .chain()
      .command(({ tr }) => {
        tr.setNodeAttribute(pos, 'bid', bid)
        return true
      })
      .run()
  }

  const after = $from.after(1)
  editor
    .chain()
    .insertContentAt(after, {
      type: 'annotation',
      attrs: { anchor: bid },
      content: [{ type: 'paragraph' }],
    })
    .focus(after + 2)
    .run()
  return true
}

/**
 * Put a page link at the end of the open document.
 *
 * Used by the sidebar "+": it creates the page and then links it in one step,
 * so the page exists both in the tree and in the Markdown.
 */
export function appendPageLinkAtEnd(page: { relPath: string; title: string }): void {
  const editor = getCurrentEditor()
  if (!editor) return
  editor
    .chain()
    .focus('end')
    .insertContent({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ type: 'pageLink', attrs: { relPath: page.relPath, title: page.title } }],
    })
    .run()
}
