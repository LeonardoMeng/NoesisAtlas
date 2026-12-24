export type PageType = 'note' | 'folder'

export interface PageNode {
  /** Path relative to the workspace root, posix separators. */
  relPath: string
  title: string
  icon?: string
  type: PageType
  order: number
  mtime: number
  children: PageNode[]
}

export const FOLDER_INDEX = '_index.md'

export function sortPages(nodes: PageNode[]): PageNode[] {
  return [...nodes].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order
    return a.title.localeCompare(b.title, 'zh-Hans-CN')
  })
}

/** Turn a page title into a safe file name. Keeps CJK, strips path separators. */
export function slugify(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80)
  return cleaned || 'Untitled'
}

export function flattenPages(nodes: PageNode[], out: PageNode[] = []): PageNode[] {
  for (const node of nodes) {
    out.push(node)
    flattenPages(node.children, out)
  }
  return out
}

export function findPage(nodes: PageNode[], relPath: string): PageNode | null {
  for (const node of nodes) {
    if (node.relPath === relPath) return node
    const hit = findPage(node.children, relPath)
    if (hit) return hit
  }
  return null
}

/** Ancestors of a page, root first, excluding the page itself. */
export function pageTrail(nodes: PageNode[], relPath: string): PageNode[] {
  const trail: PageNode[] = []
  const walk = (list: PageNode[], chain: PageNode[]): boolean => {
    for (const node of list) {
      if (node.relPath === relPath) {
        trail.push(...chain)
        return true
      }
      if (walk(node.children, [...chain, node])) return true
    }
    return false
  }
  walk(nodes, [])
  return trail
}

export function siblingList(nodes: PageNode[], relPath: string): PageNode[] | null {
  const parent = relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : ''
  if (!parent) return nodes
  const parentNode = findPage(nodes, parent)
  return parentNode ? parentNode.children : null
}

export function parentPath(relPath: string): string | null {
  return relPath.includes('/') ? relPath.slice(0, relPath.lastIndexOf('/')) : null
}

export function baseName(relPath: string): string {
  return relPath.includes('/') ? relPath.slice(relPath.lastIndexOf('/') + 1) : relPath
}

/** Value that sorts strictly between two neighbours (fractional indexing). */
export function orderBetween(prev: number | undefined, next: number | undefined): number {
  if (prev === undefined && next === undefined) return 1
  if (prev === undefined) return (next as number) - 1
  if (next === undefined) return prev + 1
  return (prev + next) / 2
}

export interface HeadingItem {
  level: number
  text: string
  /** Set when the heading is nothing but a link to another page. */
  href?: string
}

/** Top-level H1–H3 headings of a markdown body, skipping fenced code. */
export function extractHeadings(markdown: string): HeadingItem[] {
  const headings: HeadingItem[] = []
  let inFence = false
  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s{0,3}```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const match = /^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line)
    if (match) headings.push({ level: match[1]!.length, text: match[2]! })
  }
  return headings
}

export interface DocStructure {
  headings: HeadingItem[]
  /** For every markdown link, the index of the heading it sits under (-1 = none). */
  anchors: Record<string, number>
}

/**
 * Headings plus where each link falls relative to them. Lets the sidebar nest a
 * subpage under the heading it was created in, instead of listing every child
 * flat below its parent.
 */
export function extractStructure(markdown: string): DocStructure {
  const headings: HeadingItem[] = []
  const anchors: Record<string, number> = {}
  let inFence = false

  for (const line of markdown.split(/\r?\n/)) {
    if (/^\s{0,3}```/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue

    const heading = /^\s{0,3}(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line)
    if (heading) {
      const body = heading[2]!
      // `## 🧠 [Title](Page.md)` — a subpage rendered *as* a heading, so its
      // level is the only thing the outline needs to know.
      const link = /^\s*\S*\s*\[[^\]]*\]\((?:<([^>]*)>|([^)]+))\)\s*$/.exec(body)
      const href = link ? (link[1] ?? link[2] ?? '').trim() : ''
      headings.push({
        level: heading[1]!.length,
        text: body.replace(/\[([^\]]*)\]\([^)]*\)/, '$1').trim(),
        ...(href ? { href } : {}),
      })
      continue
    }

    // Destinations may be `<...>`-wrapped (required when they contain spaces)
    // and may carry an optional `"title"` suffix.
    for (const match of line.matchAll(/\[[^\]]*\]\((?:<([^>]*)>|([^)]+))\)/g)) {
      const raw = (match[1] ?? match[2] ?? '').trim().replace(/\s+"[^"]*"$/, '')
      if (raw && !(raw in anchors)) anchors[raw] = headings.length - 1
    }
  }

  return { headings, anchors }
}
