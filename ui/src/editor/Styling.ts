import { Mark, mergeAttributes } from '@tiptap/core'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    styling: {
      setStyling: (attributes: { color: string | null; background: string | null }) => ReturnType
      unsetStyling: () => ReturnType
    }
  }
}

export interface StylingAttrs {
  color: string | null
  background: string | null
}

const styleOf = (attrs: StylingAttrs): string =>
  [
    attrs.color ? `color: ${attrs.color}` : '',
    attrs.background ? `background-color: ${attrs.background}` : '',
  ]
    .filter(Boolean)
    .join('; ')

/**
 * Inline colour styling (`<span style="color: …; background-color: …">`).
 *
 * Kept as one mark instead of separate colour / background extensions so the
 * markdown round-trip has exactly one wrapper to reason about.
 */
export const Styling = Mark.create({
  name: 'styling',

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => element.style.color || null,
        renderHTML: () => ({}),
      },
      background: {
        default: null,
        parseHTML: (element) => element.style.backgroundColor || null,
        renderHTML: () => ({}),
      },
    }
  },

  parseHTML() {
    return [
      {
        tag: 'span',
        getAttrs: (element) => {
          const style = (element as HTMLElement).style
          if (!style.color && !style.backgroundColor) return false
          return null
        },
      },
    ]
  },

  renderHTML({ mark }) {
    const attrs = mark.attrs as StylingAttrs
    return ['span', mergeAttributes({ style: styleOf(attrs) }), 0]
  },

  addCommands() {
    return {
      setStyling:
        (attributes) =>
        ({ commands }) =>
          commands.setMark(this.name, attributes),
      unsetStyling:
        () =>
        ({ commands }) =>
          commands.unsetMark(this.name),
    }
  },
})
