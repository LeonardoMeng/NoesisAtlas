import type { DocStructure, HeadingItem, PageFrontmatter, PageNode } from './notes'
import type { Keymap } from './shared/commands'
import type { Locale } from './shared/i18n'

export type { PageFrontmatter, PageNode }

export interface PageDocument {
  relPath: string
  title: string
  frontmatter: PageFrontmatter
  markdown: string
  mtime: number
}

export interface WorkspaceInfo {
  root: string
  name: string
  pages: PageNode[]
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

export interface Bootstrap {
  workspace: { root: string; name: string } | null
  pages: PageNode[]
  startPage: string | null
}

/** Everything the UI may ask of its host. The seam that keeps it portable. */
export interface UiApi {
  /** Hides every control that would change a note. */
  readOnly: boolean
  workspace: {
    bootstrap(): Promise<Bootstrap>
    open(path?: string | null): Promise<WorkspaceInfo | null>
    /** Fires when files change outside the app (vim, git pull, Finder). */
    onChanged(callback: (paths: string[]) => void): () => void
  }
  pages: {
    scan(): Promise<PageNode[]>
    read(relPath: string): Promise<PageDocument>
    outline(relPath: string): Promise<HeadingItem[]>
    structure(relPath: string): Promise<DocStructure>
    save(relPath: string, document: { frontmatter: PageFrontmatter; markdown: string }): Promise<{ mtime: number }>
    create(parentRelPath: string | null, title: string): Promise<PageNode>
    createChild(parentRelPath: string, title: string): Promise<{ node: PageNode; parentRelPath: string }>
    createFolder(parentRelPath: string | null, title: string): Promise<PageNode>
    rename(relPath: string, title: string): Promise<{ relPath: string }>
    trash(relPath: string): Promise<void>
    move(relPath: string, newParentRelPath: string | null, index: number): Promise<void>
  }
  assets: {
    /** Persist a pasted image under `<workspace>/images/` and return its relative path. */
    saveImage(data: ArrayBuffer, mime: string): Promise<{ relPath: string }>
    /** Download a remote image (or inline data url) into `images/`. */
    importImage(url: string): Promise<{ relPath: string }>
  }
  history: {
    list(relPath: string): Promise<HistoryEntry[]>
    read(relPath: string, id: string): Promise<string>
    restore(relPath: string, id: string): Promise<void>
  }
  search(query: string): Promise<SearchHit[]>
  app: {
    rememberPage(relPath: string | null): Promise<void>
    /** Keep the menu's accelerator labels in sync with the user's keymap. */
    setKeymap(keymap: Keymap): Promise<void>
    setLocale(locale: Locale): Promise<void>
    onLocale(callback: (locale: Locale) => void): () => void
    onFullscreen(callback: (fullscreen: boolean) => void): () => void
    onCommand(callback: (id: string) => void): () => void
  }
}
