import { Extension } from '@tiptap/core'

/**
 * Every top-level block can carry a stable id (`<!-- ^abc123 -->` in markdown).
 *
 * Applied as a global attribute so each node type does not have to declare it
 * again; ids are only written for blocks that something refers to (currently
 * annotations).
 */
export const BlockId = Extension.create({
  name: 'blockId',

  addGlobalAttributes() {
    return [
      {
        types: [
          'paragraph',
          'heading',
          'bulletList',
          'orderedList',
          'taskList',
          'blockquote',
          'codeBlock',
          'callout',
          'annotation',
          'horizontalRule',
          'table',
          'image',
        ],
        attributes: {
          bid: {
            default: null,
            parseHTML: (element) => element.getAttribute('data-bid'),
            renderHTML: (attributes) =>
              attributes.bid ? { 'data-bid': String(attributes.bid) } : {},
          },
        },
      },
    ]
  },
})

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'

/** Short, stable, collision-unlikely id (6 chars, base36). */
export function newBlockId(): string {
  let id = ''
  for (let index = 0; index < 6; index += 1) {
    id += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  }
  return id
}
