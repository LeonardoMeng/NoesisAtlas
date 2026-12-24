import type { PageFrontmatter, PageNode } from './notes'

/** Opaque version of a page's content. Equal revisions mean equal content. */
export type Revision = string

export interface PageContent {
  frontmatter: PageFrontmatter
  markdown: string
}

export interface PageDocument extends PageContent {
  relPath: string
  title: string
  mtime: number
  revision: Revision
}

export interface Workspace {
  root: string
  name: string
}

export interface SearchHit {
  relPath: string
  title: string
  icon?: string
  snippet: string
  score: number
}

export interface HistoryEntry {
  id: string
  ts: number
  bytes: number
}

/** A value, not an exception: error classes do not survive Electron IPC. */
export type SaveResult =
  | { status: 'saved'; revision: Revision; mtime: number }
  | { status: 'conflict' }

/**
 * How the UI reaches notes. Each platform supplies one implementation; the UI
 * never touches files itself. Paths are relative to the workspace root.
 */
export interface DocumentClient {
  /** Hides every control that would change a note. */
  readonly readOnly: boolean

  /** The workspace to open at launch, if there is one. */
  workspace(): Promise<Workspace | null>
  /** Ask the user for another workspace; null when they cancel. */
  chooseWorkspace(): Promise<Workspace | null>
  /** Calls back after files change, whoever changed them. Returns an unsubscribe. */
  watch(callback: () => void): () => void

  list(): Promise<PageNode[]>
  read(relPath: string): Promise<PageDocument>
  search(query: string): Promise<SearchHit[]>
  /** An address the page can load a workspace image from. */
  imageUrl(relPath: string): string

  /** Writes only while the page is still at `ifRevision`; a missing page is a conflict. */
  save(relPath: string, content: PageContent, ifRevision: Revision): Promise<SaveResult>
  create(parentRelPath: string | null, title: string): Promise<PageNode>
  /** The parent moves when it turns from a note into a folder. */
  createChild(parentRelPath: string, title: string): Promise<{ node: PageNode; parentRelPath: string }>
  createFolder(parentRelPath: string | null, title: string): Promise<PageNode>
  /** Resolves to the page's new path. */
  rename(relPath: string, title: string): Promise<string>
  /** Resolves to the page's new path. */
  move(relPath: string, parentRelPath: string | null, index: number): Promise<string>
  trash(relPath: string): Promise<void>

  /** Stores a pasted image in the workspace and resolves to its path. */
  saveImage(data: ArrayBuffer, mime: string): Promise<string>
  /** Downloads a remote image (or data url) into the workspace and resolves to its path. */
  importImage(url: string): Promise<string>

  history: {
    list(relPath: string): Promise<HistoryEntry[]>
    read(relPath: string, id: string): Promise<string>
    restore(relPath: string, id: string): Promise<void>
  }
}
