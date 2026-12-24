import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const flashKey = new PluginKey<string | null>('flashHighlight')

/**
 * Momentarily highlights a block by id.
 *
 * Implemented as a ProseMirror decoration rather than a DOM class: the editor
 * re-renders nodes freely, and a class added by hand is wiped on the next
 * redraw (the panel's "jump to annotation" would silently do nothing).
 */
export const FlashHighlight = Extension.create({
  name: 'flashHighlight',

  addProseMirrorPlugins() {
    return [
      new Plugin<string | null>({
        key: flashKey,
        state: {
          init: () => null,
          apply: (tr, value) => {
            const meta = tr.getMeta(flashKey)
            return meta === undefined ? value : (meta as string | null)
          },
        },
        props: {
          decorations(state) {
            const id = flashKey.getState(state)
            if (!id) return DecorationSet.empty
            const decorations: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (node.attrs?.bid === id) {
                decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-flash' }))
                return false
              }
              return true
            })
            return DecorationSet.create(state.doc, decorations)
          },
        },
      }),
    ]
  },
})

/** Reveal a block by id: scroll it into view and flash it briefly. */
export function flashBlock(editor: { view: import('@tiptap/pm/view').EditorView } | null, id: string): boolean {
  if (!editor) return false
  const { tr } = editor.view.state
  let found = false
  editor.view.state.doc.descendants((node, pos) => {
    if (found) return false
    if (node.attrs?.bid === id) {
      found = true
      const dom = editor.view.nodeDOM(pos)
      if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'center', behavior: 'smooth' })
      return false
    }
    return true
  })
  if (!found) return false

  editor.view.dispatch(tr.setMeta(flashKey, id))
  window.setTimeout(() => {
    editor.view.dispatch(editor.view.state.tr.setMeta(flashKey, null))
  }, 900)
  return true
}
