import type { Vault, VaultFile } from '@noesis/core'
import type { PageDocument, SearchHit } from '../documents'
import { parseDocument } from './frontmatter'
import { FOLDER_INDEX, flattenPages, sortPages, type PageNode, type PageType } from './pages'

/** `images` holds pasted pictures, not notes. Hidden names are skipped as well. */
const IGNORED = new Set(['node_modules', 'out', 'dist', 'images'])
const SEARCH_LIMIT = 40

const isNote = (name: string): boolean => /\.md$/i.test(name)

export interface VaultNotes {
  list(): Promise<PageNode[]>
  read(relPath: string): Promise<PageDocument>
  search(query: string): Promise<SearchHit[]>
}

function toDocument(relPath: string, file: VaultFile | null): PageDocument {
  const { frontmatter, body } = parseDocument(file ? new TextDecoder().decode(file.bytes) : '')
  const name = relPath.slice(relPath.lastIndexOf('/') + 1)
  return {
    relPath,
    title: String(frontmatter.title ?? '') || name.replace(/\.md$/i, ''),
    frontmatter,
    markdown: body,
    mtime: file?.modifiedAt ?? (Date.parse(String(frontmatter.updated ?? '')) || 0),
    revision: file?.revision ?? '',
  }
}

/** Reads a vault the way the UI shows it: Markdown files, and folders as pages. */
export function createVaultNotes(vault: Pick<Vault, 'read' | 'list'>): VaultNotes {
  const toNode = (type: PageType, document: PageDocument, children: PageNode[]): PageNode => ({
    relPath: document.relPath,
    title: document.title,
    icon: document.frontmatter.icon === undefined ? undefined : String(document.frontmatter.icon),
    type,
    order: Number(document.frontmatter.order) || 0,
    mtime: document.mtime,
    children,
  })

  /** A folder's own text lives in its index file, which may be missing. */
  const readFolder = async (relPath: string): Promise<PageDocument> =>
    toDocument(relPath, await vault.read(`${relPath}/${FOLDER_INDEX}`))

  const readNode = async (relPath: string, kind: 'file' | 'directory'): Promise<PageNode | null> => {
    if (kind === 'directory') {
      const [folder, children] = await Promise.all([readFolder(relPath), scan(relPath)])
      return toNode('folder', folder, children)
    }
    const file = await vault.read(relPath)
    return file && toNode('note', toDocument(relPath, file), [])
  }

  const scan = async (dir: string): Promise<PageNode[]> => {
    const nodes: PageNode[] = []
    for (const { name, kind } of await vault.list(dir)) {
      if (name.startsWith('.') || IGNORED.has(name) || name === FOLDER_INDEX) continue
      if (kind === 'file' && !isNote(name)) continue
      const relPath = dir ? `${dir}/${name}` : name
      try {
        const node = await readNode(relPath, kind)
        if (node) nodes.push(node)
      } catch (error) {
        // One unreadable file must not hide every other note.
        console.error('[notes]', relPath, error)
      }
    }
    return sortPages(nodes)
  }

  const read = async (relPath: string): Promise<PageDocument> => {
    if (isNote(relPath)) {
      const file = await vault.read(relPath)
      if (!file) throw new Error(`Page not found: ${relPath}`)
      return toDocument(relPath, file)
    }
    const folder = await readFolder(relPath)
    if (!folder.revision && (await vault.list(relPath)).length === 0) {
      throw new Error(`Page not found: ${relPath}`)
    }
    return folder
  }

  const search = async (query: string): Promise<SearchHit[]> => {
    const needle = query.trim().toLowerCase()
    const hits: SearchHit[] = []
    for (const { relPath, title, icon } of flattenPages(await scan(''))) {
      if (title.toLowerCase().includes(needle)) {
        hits.push({ relPath, title, icon, snippet: '', score: 0 })
        continue
      }
      const body = await read(relPath).then((page) => page.markdown, () => '')
      const at = body.toLowerCase().indexOf(needle)
      if (at < 0) continue
      const snippet = body.slice(Math.max(0, at - 40), at + needle.length + 60).replace(/\s+/g, ' ').trim()
      hits.push({ relPath, title, icon, snippet, score: 1 })
    }
    return hits.sort((a, b) => a.score - b.score).slice(0, SEARCH_LIMIT)
  }

  return { list: () => scan(''), read, search }
}
