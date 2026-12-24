import { mergeAttributes, Node } from '@tiptap/core'

/**
 * Callout — Notion's coloured callout box.
 *
 * Stored as a GitHub alert (`> [!NOTE]`), so the file stays readable on GitHub
 * and in Obsidian instead of becoming an opaque custom syntax.
 */
export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      emoji: {
        default: '💡',
        parseHTML: (element) => element.getAttribute('data-emoji') ?? '💡',
        renderHTML: (attributes) => ({ 'data-emoji': attributes.emoji as string }),
      },
      tone: {
        default: 'note',
        parseHTML: (element) => element.getAttribute('data-tone') ?? 'note',
        renderHTML: (attributes) => ({ 'data-tone': attributes.tone as string }),
      },
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },

  renderHTML({ HTMLAttributes }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', class: 'nb-callout' }), 0]
  },
})

export const CALLOUT_TONES: Record<string, { emoji: string; label: string }> = {
  note: { emoji: '💡', label: 'NOTE' },
  tip: { emoji: '✅', label: 'TIP' },
  important: { emoji: '📌', label: 'IMPORTANT' },
  warning: { emoji: '⚠️', label: 'WARNING' },
}
