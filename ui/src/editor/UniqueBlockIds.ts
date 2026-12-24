import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import type { Node as PMNode } from '@tiptap/pm/model'
import { newBlockId } from './BlockId'

/**
 * Keeps block ids unique.
 *
 * Copy/paste duplicates a block together with its `bid`, which makes the id
 * ambiguous: the annotations panel would always jump to the first copy and the
 * markdown would carry two `<!-- ^same -->` markers. After every change we give
 * the second and later copies a fresh id and re-point the annotations that sit
 * under them.
 *
 * An annotation belongs to the nearest preceding block carrying its anchor —
 * exactly the layout rule used when one is inserted.
 */

interface Occurrence {
  id: string
  pos: number
  fresh?: string
}

function collectOccurrences(doc: PMNode): Occurrence[] {
  const seen = new Set<string>()
  const occurrences: Occurrence[] = []

  doc.descendants((node, pos) => {
    const bid = node.attrs?.bid
    if (typeof bid === 'string' && bid) {
      if (seen.has(bid)) occurrences.push({ id: bid, pos, fresh: newBlockId() })
      else {
        seen.add(bid)
        occurrences.push({ id: bid, pos })
      }
    }
    return true
  })

  return occurrences.sort((a, b) => a.pos - b.pos)
}

export const UniqueBlockIds = Extension.create({
  name: 'uniqueBlockIds',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        appendTransaction: (transactions, _oldState, state) => {
          if (!transactions.some((transaction) => transaction.docChanged)) return null

          const occurrences = collectOccurrences(state.doc)
          const duplicates = occurrences.filter((entry) => entry.fresh)
          if (duplicates.length === 0) return null

          const transaction = state.tr
          const used = new Set(occurrences.map((entry) => entry.id))

          for (const duplicate of duplicates) {
            let id = newBlockId()
            while (used.has(id)) id = newBlockId()
            used.add(id)

            transaction.setNodeAttribute(duplicate.pos, 'bid', id)
          }

          return transaction
        },
      }),
    ]
  },
})
