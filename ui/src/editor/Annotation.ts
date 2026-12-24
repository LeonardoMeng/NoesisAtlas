import { mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { AnnotationView } from './AnnotationView'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    annotation: {
      insertAnnotation: (attributes: { anchor: string | null; title?: string }) => ReturnType
    }
  }
}

/**
 * 解析 — an explanatory note attached to a block.
 *
 * Stored as a GitHub alert preceded by an anchor marker:
 *
 * ```markdown
 * 这句话需要解释。<!-- ^a1b2c3 -->
 *
 * <!-- @a1b2c3 -->
 * > [!NOTE] 解析
 * > 正文…
 * ```
 *
 * The body is real content (readable in any editor); only the collapse state is
 * a view concern (see docs/adr/0001-annotations.md).
 */
export const Annotation = Node.create({
  name: 'annotation',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      title: {
        default: '解析',
        parseHTML: (element) => element.getAttribute('data-title') ?? '解析',
        renderHTML: (attributes) => ({ 'data-title': attributes.title as string }),
      },
      anchor: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-anchor'),
        renderHTML: (attributes) =>
          attributes.anchor ? { 'data-anchor': String(attributes.anchor) } : {},
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-annotation]' }]
  },

  addNodeView() {
    return ReactNodeViewRenderer(AnnotationView)
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-annotation': '', class: 'nb-annotation' }),
      0,
    ]
  },

  addCommands() {
    return {
      insertAnnotation:
        (attributes) =>
        ({ chain }) =>
          chain()
            .insertContent({
              type: 'annotation',
              attrs: { title: attributes.title ?? '解析', anchor: attributes.anchor },
              content: [{ type: 'paragraph' }],
            })
            .run(),
    }
  },
})
