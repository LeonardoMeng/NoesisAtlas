import { translate } from '../shared/i18n'
import type { AppStore } from '../store'
import { getCurrentEditor } from '../editor/current'
import { flashBlock } from '../editor/FlashHighlight'
import type { PanelApi, PanelAnchor, AnnotationItem } from './types'
import { newBlockId } from '../editor/BlockId'
import type { Node as PMNode } from '@tiptap/pm/model'

/** Host implementation of the panel contract. Swappable for an iframe bridge. */
export function createPanelApi(store: AppStore): PanelApi {
  return {
    pages: {
      list: () => store.getState().documents.list(),
      read: (relPath) => store.getState().documents.read(relPath),
    },

    editor: {
      current: () => {
        const state = store.getState()
        const editor = getCurrentEditor()
        const selectionText = editor
          ? editor.state.doc.textBetween(editor.state.selection.from, editor.state.selection.to, ' ')
          : ''
        return { relPath: state.activeRel, selectionText }
      },

      subscribe: (listener: () => void) => {
        const editor = getCurrentEditor()
        if (!editor) return () => {}
        const update = () => listener()
        editor.on('update', update)
        editor.on('selectionUpdate', update)
        return () => {
          editor.off('update', update)
          editor.off('selectionUpdate', update)
        }
      },

      reveal: async (anchor: PanelAnchor) => {

        const state = store.getState()
        if (anchor.relPath && state.activeRel !== anchor.relPath) {
          await state.openPage(anchor.relPath)
          await new Promise((resolve) => setTimeout(resolve, 250))
        }

        if (anchor.blockId && flashBlock(getCurrentEditor(), anchor.blockId)) return

        if (anchor.headingText) {
          state.scrollToHeading(
            Math.max(0, state.outline.findIndex((item) => item.text === anchor.headingText)),
          )
        }
      },
    },

    annotations: {
      list: () => collectAnnotations(),

      reanchor: (index) => {
        const editor = getCurrentEditor()
        if (!editor) return false
        const target = findAnnotation(editor.state.doc, index)
        if (!target) return false

        const parent = editor.state.doc
        let previous: PMNode | null = null
        let previousPos = 0
        parent.forEach((child, offset) => {
          if (offset + child.nodeSize === target.pos) {
            previous = child
            previousPos = offset
          }
        })
        if (!previous) return false

        const existing = (previous as PMNode).attrs?.bid
        const bid = typeof existing === 'string' && existing ? existing : newBlockId()

        const transaction = editor.state.tr
        if (!existing) transaction.setNodeAttribute(previousPos, 'bid', bid)
        transaction.setNodeAttribute(target.pos, 'anchor', bid)
        editor.view.dispatch(transaction)
        return true
      },

      remove: (index) => {
        const editor = getCurrentEditor()
        if (!editor) return false
        const target = findAnnotation(editor.state.doc, index)
        if (!target) return false
        editor.view.dispatch(editor.state.tr.delete(target.pos, target.pos + target.size))
        return true
      },
    },

    nav: {
      openPage: (relPath) => store.getState().openPage(relPath),
    },

    ui: {
      notify: (message) => console.info('[panel]', translate(store.getState().locale, 'app.name'), message),
    },
  }
}


function findAnnotation(
  doc: PMNode,
  index: number,
): { pos: number; size: number } | null {
  let found: { pos: number; size: number } | null = null
  let counter = 0
  doc.descendants((node, pos) => {
    if (node.type.name !== 'annotation') return true
    if (counter === index) {
      found = { pos, size: node.nodeSize }
      return false
    }
    counter += 1
    return true
  })
  return found
}

/** Every annotation in the open document, in reading order. */
function collectAnnotations(): AnnotationItem[] {
  const editor = getCurrentEditor()
  if (!editor) return []

  const ids = new Set<string>()
  editor.state.doc.descendants((node) => {
    const bid = node.attrs?.bid
    if (bid) ids.add(String(bid))
    return true
  })

  const items: AnnotationItem[] = []
  let index = 0
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== 'annotation') return true
    const anchor = node.attrs.anchor ? String(node.attrs.anchor) : null
    const orphan = !anchor || !ids.has(anchor)
    // Re-anchoring needs a block before it to attach to.
    const canReanchor = pos > 0
    items.push({
      index: index++,
      anchor,
      title: String(node.attrs.title ?? ''),
      preview: node.textContent.trim().slice(0, 80),
      orphan,
      canReanchor,
    })
    return false
  })
  return items
}
