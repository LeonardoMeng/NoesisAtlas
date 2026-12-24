import { InputRule, mergeAttributes, Node } from '@tiptap/core'
import { ReactNodeViewRenderer } from '@tiptap/react'
import { MathView } from './MathView'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    math: {
      insertInlineMath: (latex: string) => ReturnType
      insertMathBlock: (latex: string) => ReturnType
    }
  }
}

/** Inline formula: `$E=mc^2$`. */
export const InlineMath = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-math-inline') ?? '',
        renderHTML: (attributes) => ({ 'data-math-inline': attributes.latex as string }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-math-inline]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes, { class: 'nb-math-inline' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathView)
  },

  addInputRules() {
    return [
      // Display maths typed in one go: `$$…$$`. Added before the inline rule so
      // the closing `$$` is not mistaken for an inline pair. Without this the
      // LaTeX stayed literal text and was escaped to `\\frac` when saved.
      new InputRule({
        find: /(?<=^|\s)\$\$([^$\n]+)\$\$$/,
        handler: ({ range, match, chain }) => {
          chain().deleteRange(range).insertMathBlock(match[1]!.trim()).run()
        },
      }),
      // Conservative on purpose: no whitespace inside, so "$5 and $" stays
      // prose. Anything with spaces is inserted from the toolbar instead.
      new InputRule({
        // Lookbehind so the leading space is not swallowed by deleteRange.
        find: /(?<=^|\s)\$([^\s$]+)\$$/,
        handler: ({ state, range, match, chain }) => {
          void state
          const latex = match[1]
          chain().deleteRange(range).insertInlineMath(latex!).run()
        },
      }),
    ]
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex) =>
        ({ chain }) =>
          chain().insertContent({ type: this.name, attrs: { latex } }).run(),
    }
  },
})

/** Block formula: a `$$` fenced line pair. */
export const MathBlock = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      latex: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-math-block') ?? '',
        renderHTML: (attributes) => ({ 'data-math-block': attributes.latex as string }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-math-block]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { class: 'nb-math-block' })]
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathView)
  },

  addCommands() {
    return {
      insertMathBlock:
        (latex) =>
        ({ chain }) =>
          chain().insertContent({ type: this.name, attrs: { latex } }).run(),
    }
  },
})
