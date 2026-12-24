import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

const pageLinkKey = new PluginKey('pageLinkStyle')

/**
 * Marks a paragraph that is nothing but a link to another page.
 *
 * Older notes insert subpages as `[📄 Title](Page.md)`; newer ones use a real
 * heading. Both should read the same in the document, so the plain-link form is
 * styled like the heading it would have been.
 */
export const PageLinkStyle = Extension.create({
  name: 'pageLinkStyle',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: pageLinkKey,
        props: {
          decorations(state) {
            const decorations: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (node.type.name !== 'paragraph' || node.childCount !== 1) return true
              const child = node.firstChild
              if (!child?.isText) return true
              const link = child.marks.find((mark) => mark.type.name === 'link')
              const href = String(link?.attrs.href ?? '')
              if (!href.toLowerCase().endsWith('.md')) return true
              const text = child.text ?? ''
              // Only the whole paragraph, and only a page-shaped link.
              if (text.length > 120) return true
              decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: 'nb-pagelink' }))
              return true
            })
            return DecorationSet.create(state.doc, decorations)
          },
        },
      }),
    ]
  },
})
