import type { Node as PMNode, Slice } from '@tiptap/pm/model'
import { Fragment, Slice as SliceCtor } from '@tiptap/pm/model'
import { newBlockId } from './BlockId'

/**
 * Paste is where block ids get duplicated: copying a block carries its
 * `<!-- ^id -->` marker, so the copy would claim the same id. That makes the
 * annotations panel ambiguous and writes two identical markers into the file.
 *
 * Every pasted block therefore gets a fresh id, and annotations inside the same
 * slice are re-pointed at the copy they arrived with.
 */
export function dedupePastedSlice(slice: Slice, document: PMNode): Slice {
  const used = new Set<string>()
  document.descendants((node) => {
    const bid = node.attrs?.bid
    if (typeof bid === 'string' && bid) used.add(bid)
    return true
  })

  const freshId = (): string => {
    let id = newBlockId()
    while (used.has(id)) id = newBlockId()
    used.add(id)
    return id
  }

  /** Pasted blocks may repeat an id among themselves; track the latest mapping. */
  const remap = new Map<string, string>()

  const mapNode = (node: PMNode): PMNode => {
    if (node.isText) return node

    let attrs = node.attrs
    const bid = typeof attrs?.bid === 'string' && attrs.bid ? (attrs.bid as string) : ''

    if (bid) {
      const id = freshId()
      remap.set(bid, id)
      attrs = { ...attrs, bid: id }
    }

    if (node.type.name === 'annotation') {
      const anchor = typeof attrs?.anchor === 'string' ? (attrs.anchor as string) : ''
      const mapped = remap.get(anchor)
      if (mapped) attrs = { ...attrs, anchor: mapped }
    }

    const children: PMNode[] = []
    node.content.forEach((child) => children.push(mapNode(child)))

    const attrsChanged = attrs !== node.attrs
    const childrenUnchanged =
      children.length === node.content.childCount &&
      children.every((child, index) => child === node.content.child(index))

    if (!attrsChanged && childrenUnchanged) return node
    return node.type.create(attrs, children, node.marks)
  }

  const children: PMNode[] = []
  slice.content.forEach((node) => children.push(mapNode(node)))

  const unchanged = children.every((child, index) => child === slice.content.child(index))
  if (unchanged) return slice

  return new SliceCtor(Fragment.fromArray(children), slice.openStart, slice.openEnd)
}
