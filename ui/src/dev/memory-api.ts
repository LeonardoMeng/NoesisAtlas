import type { PageDocument, SearchHit, UiApi } from '../api'
import {
  FOLDER_INDEX,
  extractHeadings,
  extractStructure,
  flattenPages,
  parseDocument,
  sortPages,
  type PageNode,
} from '../notes'

const noSubscription = (): (() => void) => () => {}

async function rejectWrite(): Promise<never> {
  throw new Error('This workspace is read-only')
}

/** A read-only workspace held in memory. Keys are workspace-relative paths. */
export function createMemoryApi(name: string, files: Record<string, string>): UiApi {
  const readPage = (relPath: string): PageDocument => {
    const isFolder = Object.keys(files).some((path) => path.startsWith(`${relPath}/`))
    const source = files[isFolder ? `${relPath}/${FOLDER_INDEX}` : relPath] ?? (isFolder ? '' : undefined)
    if (source === undefined) throw new Error(`Page not found: ${relPath}`)
    const { frontmatter, body } = parseDocument(source)
    const fileName = relPath.slice(relPath.lastIndexOf('/') + 1).replace(/\.md$/, '')
    return {
      relPath,
      title: frontmatter.title ?? fileName,
      frontmatter,
      markdown: body,
      mtime: Date.parse(frontmatter.updated ?? '') || 0,
    }
  }

  const toNode = (relPath: string, type: PageNode['type'], children: PageNode[]): PageNode => {
    const { title, frontmatter, mtime } = readPage(relPath)
    return { relPath, title, icon: frontmatter.icon, type, order: frontmatter.order ?? 0, mtime, children }
  }

  const scan = (dir = ''): PageNode[] => {
    const prefix = dir ? `${dir}/` : ''
    const nodes: PageNode[] = []
    const folders = new Set<string>()
    for (const path of Object.keys(files)) {
      if (!path.startsWith(prefix)) continue
      const [first = '', ...rest] = path.slice(prefix.length).split('/')
      if (rest.length > 0) folders.add(prefix + first)
      else if (first !== FOLDER_INDEX) nodes.push(toNode(path, 'note', []))
    }
    for (const folder of folders) nodes.push(toNode(folder, 'folder', scan(folder)))
    return sortPages(nodes)
  }

  const search = (query: string): SearchHit[] => {
    const needle = query.trim().toLowerCase()
    const hits: SearchHit[] = []
    for (const page of flattenPages(scan())) {
      const body = readPage(page.relPath).markdown
      const at = needle ? body.toLowerCase().indexOf(needle) : -1
      const inTitle = page.title.toLowerCase().includes(needle)
      if (!inTitle && at < 0) continue
      const snippet =
        inTitle || at < 0
          ? ''
          : body.slice(Math.max(0, at - 40), at + needle.length + 60).replace(/\s+/g, ' ').trim()
      hits.push({ relPath: page.relPath, title: page.title, icon: page.icon, snippet, score: inTitle ? 0 : 1 })
    }
    return hits.sort((a, b) => a.score - b.score)
  }

  return {
    readOnly: true,
    workspace: {
      bootstrap: async () => ({ workspace: { root: name, name }, pages: scan(), startPage: null }),
      open: async () => null,
      onChanged: noSubscription,
    },
    pages: {
      scan: async () => scan(),
      read: async (relPath) => readPage(relPath),
      outline: async (relPath) => extractHeadings(readPage(relPath).markdown),
      structure: async (relPath) => extractStructure(readPage(relPath).markdown),
      save: rejectWrite,
      create: rejectWrite,
      createChild: rejectWrite,
      createFolder: rejectWrite,
      rename: rejectWrite,
      trash: rejectWrite,
      move: rejectWrite,
    },
    assets: { saveImage: rejectWrite, importImage: rejectWrite },
    history: { list: async () => [], read: rejectWrite, restore: rejectWrite },
    search: async (query) => search(query),
    app: {
      rememberPage: async () => {},
      setKeymap: async () => {},
      setLocale: async () => {},
      onLocale: noSubscription,
      onFullscreen: noSubscription,
      onCommand: noSubscription,
    },
  }
}
