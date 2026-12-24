import { createStore, type StoreApi } from 'zustand/vanilla'
import { appendPageLinkAtEnd } from './editor/current'
import { extractStructure, flattenPages, type DocStructure, type PageNode } from './notes'
import type { Keymap } from './shared/commands'
import { DEFAULT_LOCALE, isLocale, type Locale } from './shared/i18n'
import type { DocumentClient, HistoryEntry, PageContent, PageDocument, Revision, Workspace } from './documents'
import { defaultKeymap, loadKeymap, persistKeymap } from './keymap'
import {
  resolveInitialPreset,
  persistTextPreset,
  type TextPresetId,
} from './typography'

type SaveState = 'idle' | 'saving' | 'saved'

/**
 * Crash guard: every keystroke also lands in localStorage, so even a hard kill
 * inside the 600ms autosave window leaves something to recover.
 */
function draftKey(relPath: string): string {
  return `noesis:draft:${relPath}`
}

function readDraft(relPath: string): { markdown: string; at: number } | null {
  try {
    const raw = localStorage.getItem(draftKey(relPath))
    return raw ? (JSON.parse(raw) as { markdown: string; at: number }) : null
  } catch {
    return null
  }
}

// Not the older 'noesis:locale': that choice covered only the UI, this one also the tutor.
const LOCALE_KEY = 'noesis:language'
const LAYOUT_KEY = 'noesis:layout'
const SIDEBAR_MIN = 200
const SIDEBAR_MAX = 380
const RAIL_MIN = 280
const RAIL_MAX = 560

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, Math.round(value)))

function initialLayout(): {
  sidebarWidth: number
  railWidth: number
  railOpen: boolean
  railTab: string
  /** Heading levels shown in the sidebar outline (1–3). */
  outlineLevels: number[]
} {
  const fallback = {
    sidebarWidth: 240,
    railWidth: 340,
    railOpen: false,
    railTab: '',
    outlineLevels: [1, 2, 3],
  }
  try {
    const raw = localStorage.getItem(LAYOUT_KEY)
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as Partial<typeof fallback>
    return {
      sidebarWidth: clamp(Number(parsed.sidebarWidth) || fallback.sidebarWidth, SIDEBAR_MIN, SIDEBAR_MAX),
      railWidth: clamp(Number(parsed.railWidth) || fallback.railWidth, RAIL_MIN, RAIL_MAX),
      railOpen: typeof parsed.railOpen === 'boolean' ? parsed.railOpen : false,
      railTab: typeof parsed.railTab === 'string' ? parsed.railTab : '',
      outlineLevels: Array.isArray(parsed.outlineLevels)
        ? parsed.outlineLevels.filter((level) => level >= 1 && level <= 3)
        : [1, 2, 3],
    }
  } catch {
    return fallback
  }
}

function persistLayout(state: {
  sidebarWidth: number
  railWidth: number
  railOpen: boolean
  railTab: string
  /** Heading levels shown in the sidebar outline (1–3). */
  outlineLevels: number[]
}): void {
  try {
    localStorage.setItem(
      LAYOUT_KEY,
      JSON.stringify({
        sidebarWidth: state.sidebarWidth,
        railWidth: state.railWidth,
        railOpen: state.railOpen,
        railTab: state.railTab,
        outlineLevels: state.outlineLevels,
      }),
    )
  } catch {
    // ignore
  }
}

function initialLocale(): Locale {
  try {
    const stored = localStorage.getItem(LOCALE_KEY)
    if (isLocale(stored)) return stored
  } catch {
    // ignore
  }
  return DEFAULT_LOCALE
}

function applyLocaleDocument(locale: Locale): void {
  document.documentElement.lang = locale === 'zh' ? 'zh-CN' : 'en'
}

function persistTabs(tabs: string[], active: string | null): void {
  try {
    localStorage.setItem('noesis:tabs', JSON.stringify({ tabs, active }))
  } catch {
    // ignore quota errors
  }
}

function restoreTabs(): { tabs: string[]; active: string | null } {
  try {
    const raw = localStorage.getItem('noesis:tabs')
    if (!raw) return { tabs: [], active: null }
    const parsed = JSON.parse(raw) as { tabs?: unknown; active?: unknown }
    return {
      tabs: Array.isArray(parsed.tabs) ? (parsed.tabs as string[]) : [],
      active: typeof parsed.active === 'string' ? parsed.active : null,
    }
  } catch {
    return { tabs: [], active: null }
  }
}

function writeDraft(relPath: string, markdown: string): void {
  try {
    localStorage.setItem(draftKey(relPath), JSON.stringify({ markdown, at: Date.now() }))
  } catch {
    // quota / private mode — the autosave still covers us
  }
}

export interface OutlineItem {
  level: number
  text: string
}

interface DropTarget {
  relPath: string
  position: 'before' | 'after' | 'inside'
}

/** Home is the learning overview; it and Chat need a tutor. */
export type Section = 'home' | 'evidence' | 'notes' | 'chat'

export interface AppState {
  documents: DocumentClient
  section: Section
  /** The topic the evidence page shows, or null for all. */
  evidenceTopic: string | null
  ready: boolean
  root: string | null
  workspaceName: string
  pages: PageNode[]
  activeRel: string | null
  doc: PageDocument | null
  expanded: Record<string, boolean>
  paletteOpen: boolean
  saveState: SaveState
  /** Bumped when the editor must reload `doc` instead of keeping its content. */
  reloadCount: number
  /** The open page changed on disk while it has unsaved edits. */
  conflict: boolean
  historyOpen: boolean
  historyEntries: HistoryEntry[]
  historyPreview: { id: string; content: string } | null
  draft: { relPath: string; markdown: string; at: number } | null
  outline: OutlineItem[]
  structures: Record<string, DocStructure>
  /** Bumped after every successful save, so derived caches can reload. */
  docVersion: number
  tocOpen: boolean
  sidebarOpen: boolean
  sidebarWidth: number
  railOpen: boolean
  railWidth: number
  /** Active panel id in the right rail ('' = first registered panel). */
  railTab: string
  /** Heading levels shown in the sidebar outline (1–3). */
  outlineLevels: number[]
  settingsOpen: boolean
  keymap: Keymap
  focusTitle: boolean
  tabs: string[]
  textPreset: TextPresetId
  locale: Locale
  dragging: string | null
  dropTarget: DropTarget | null

  setSection: (section: Section) => void
  openEvidence: (topicId: string | null) => void
  boot: () => Promise<void>
  refresh: () => Promise<void>
  openPage: (relPath: string) => Promise<void>
  toggleExpanded: (relPath: string) => void
  createPage: (parentRelPath: string | null, newTab?: boolean) => Promise<void>
  openInNewTab: (relPath: string) => Promise<void>
  closeTab: (relPath: string) => Promise<void>
  createSubpage: (parentRelPath: string) => Promise<void>
  createChildPage: (parentRelPath: string, title: string) => Promise<PageNode | null>
  createFolder: (parentRelPath: string | null, title: string) => Promise<void>
  /** Sidebar "+": a sub-page of the open page, linked at the end of it. */
  createChildAtEnd: () => Promise<void>
  renamePage: (relPath: string, title: string) => Promise<string>
  trashPage: (relPath: string) => Promise<void>
  movePage: (relPath: string, parentRelPath: string | null, index: number) => Promise<void>
  updateMarkdown: (markdown: string) => void
  handleExternal: () => Promise<void>
  /** Take the version on disk, dropping unsaved edits. */
  reloadActive: () => Promise<void>
  /** Save the unsaved edits over the version on disk. */
  overwriteExternal: () => Promise<void>
  openHistory: () => Promise<void>
  closeHistory: () => void
  previewVersion: (id: string) => Promise<void>
  restoreVersion: (id: string) => Promise<void>
  setOutline: (items: OutlineItem[]) => void
  invalidateDerived: () => void
  loadStructure: (relPath: string) => Promise<void>
  toggleSidebar: () => void
  setSidebarWidth: (width: number) => void
  toggleRail: () => void
  setRailWidth: (width: number) => void
  setRailTab: (id: string) => void
  toggleOutlineLevel: (level: number) => void
  setTextPreset: (preset: TextPresetId) => void
  setLocale: (locale: Locale) => void
  setSettingsOpen: (open: boolean) => void
  setKeymap: (keymap: Keymap) => void
  resetKeymap: () => void
  toggleToc: () => void
  scrollToHeading: (index: number) => void
  clearFocusTitle: () => void
  takeDraft: () => void
  dropDraft: () => void
  flushSave: () => Promise<void>
  openPalette: (open: boolean) => void
  chooseWorkspace: () => Promise<void>
  setDragging: (relPath: string | null) => void
  setDropTarget: (target: DropTarget | null) => void
}

function firstNote(pages: PageNode[]): PageNode | null {
  for (const page of pages) {
    if (page.type === 'note') return page
    const nested = firstNote(page.children)
    if (nested) return nested
  }
  return null
}

const isWithin = (path: string, parent: string): boolean =>
  path === parent || path.startsWith(`${parent}/`)

export type AppStore = StoreApi<AppState>

export function createAppStore(documents: DocumentClient, start: Section = 'notes'): AppStore {
  /** Restoring the last page must not leave the start section. */
  let booting = false
  // Guards against out-of-order page loads (rapid clicks, search + click).
  let openSequence = 0
  const structureInFlight = new Set<string>()

  let pendingSave: { relPath: string; content: PageContent } | null = null
  let saveTimer: ReturnType<typeof setTimeout> | null = null
  /** The disk version each page's edits are based on. */
  const baseRevisions = new Map<string, Revision>()

  // One at a time: a second save must start from the revision the first produced.
  let saveQueue: Promise<unknown> = Promise.resolve()
  const inSaveQueue = (task: () => Promise<void>): Promise<void> => {
    const result = saveQueue.then(task)
    saveQueue = result.catch(() => {})
    return result
  }

  const cancelTimer = (): void => {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = null
  }

  const cancelPending = (): void => {
    cancelTimer()
    pendingSave = null
  }

  /** Write whatever is buffered right now (page switches, window blur). */
  const flushSave = (): Promise<void> => {
    cancelTimer()
    return inSaveQueue(async () => {
      const job = pendingSave
      pendingSave = null
      if (!job) return
      try {
        const base = baseRevisions.get(job.relPath) ?? ''
        const result = await documents.save(job.relPath, job.content, base)
        const { doc, structures, docVersion } = store.getState()
        const isOpen = doc?.relPath === job.relPath
        if (result.status === 'conflict') {
          // The draft stays in localStorage, so the edits survive leaving the page.
          if (isOpen) store.setState({ conflict: true, saveState: 'idle' })
          return
        }
        baseRevisions.set(job.relPath, result.revision)
        const { [job.relPath]: _stale, ...rest } = structures
        store.setState({ structures: rest, docVersion: docVersion + 1 })
        if (isOpen) {
          store.setState({ doc: { ...doc, revision: result.revision, mtime: result.mtime } })
        }
        // Keystrokes that arrived during the save still need their draft.
        if (!pendingSave) {
          localStorage.removeItem(draftKey(job.relPath))
          store.setState({ saveState: 'saved' })
        }
      } catch (error) {
        console.error('[save]', error)
        pendingSave ??= job
      }
    })
  }

  /** Replace the open page with what is on disk. */
  const showFromDisk = (doc: PageDocument): void => {
    baseRevisions.set(doc.relPath, doc.revision)
    localStorage.removeItem(draftKey(doc.relPath))
    store.setState({
      doc,
      draft: null,
      conflict: false,
      saveState: 'idle',
      reloadCount: store.getState().reloadCount + 1,
    })
  }

  /** A page moved; tabs and the open page inside it have to follow. */
  const followPath = (from: string, to: string): void => {
    if (from === to) return
    const remap = (path: string): string => (isWithin(path, from) ? to + path.slice(from.length) : path)
    const { tabs, activeRel, doc } = store.getState()
    for (const [path, revision] of [...baseRevisions]) {
      baseRevisions.delete(path)
      baseRevisions.set(remap(path), revision)
    }
    store.setState({
      tabs: tabs.map(remap),
      activeRel: activeRel && remap(activeRel),
      doc: doc && { ...doc, relPath: remap(doc.relPath) },
    })
    persistTabs(store.getState().tabs, store.getState().activeRel)
  }

  /** Load a page into the given tab set and make it active. */
  const loadPage = async (relPath: string, tabs: string[]): Promise<void> => {
    const ticket = ++openSequence
    await flushSave()
    const doc = await documents.read(relPath)
    if (ticket !== openSequence) return
    baseRevisions.set(relPath, doc.revision)
    const saved = documents.readOnly ? null : readDraft(relPath)
    const draft = saved && saved.markdown !== doc.markdown ? { relPath, ...saved } : null
    // Reveal the opened page in the tree (its parent folders must be expanded).
    const { expanded: before, reloadCount } = store.getState()
    const expanded = { ...before }
    const parts = relPath.split('/')
    parts.pop()
    let prefix = ''
    for (const part of parts) {
      prefix = prefix ? `${prefix}/${part}` : part
      expanded[prefix] = true
    }

    store.setState({
      section: booting ? start : 'notes',
      activeRel: relPath,
      doc,
      tabs,
      expanded,
      reloadCount: reloadCount + 1,
      conflict: false,
      draft,
    })
    persistTabs(tabs, relPath)
  }

  const store = createStore<AppState>((set, get) => ({
    documents,
    section: start,
    evidenceTopic: null,
    ready: false,
    root: null,
    workspaceName: '',
    pages: [],
    activeRel: null,
    doc: null,
    expanded: {},
    paletteOpen: false,
    saveState: 'idle',
    reloadCount: 0,
    conflict: false,
    historyOpen: false,
    historyEntries: [],
    historyPreview: null,
    draft: null,
    outline: [],
    structures: {},
    docVersion: 0,
    tocOpen: localStorage.getItem('noesis:tocOpen') === '1',
    sidebarOpen: localStorage.getItem('noesis:sidebar') !== '0',
    sidebarWidth: initialLayout().sidebarWidth,
    railOpen: initialLayout().railOpen,
    railWidth: initialLayout().railWidth,
    railTab: initialLayout().railTab,
    outlineLevels: initialLayout().outlineLevels,
    settingsOpen: false,
    keymap: loadKeymap(),
    focusTitle: false,
    tabs: restoreTabs().tabs,
    textPreset: resolveInitialPreset(),
    locale: initialLocale(),
    dragging: null,
    dropTarget: null,

    setSection: (section) => set({ section }),
    openEvidence: (topicId) => set({ section: 'evidence', evidenceTopic: topicId }),

    boot: async () => {
      if (get().ready) return
      const workspace = await documents.workspace()
      const pages = workspace ? await documents.list() : []
      set({
        ready: true,
        root: workspace?.root ?? null,
        workspaceName: workspace?.name ?? '',
        pages,
      })
      if (!workspace) return

      // Restore last session's tabs, keeping only pages that still exist.
      const existing = new Set(flattenPages(pages).map((page) => page.relPath))
      const restored = get().tabs.filter((tab) => existing.has(tab))
      const rememberedActive = restoreTabs().active
      set({ tabs: restored })

      const target =
        (rememberedActive && existing.has(rememberedActive) ? rememberedActive : null) ??
        restored[0] ??
        firstNote(pages)?.relPath ??
        null
      if (!target) return
      booting = true
      try {
        await get().openPage(target)
      } finally {
        booting = false
      }
    },

    refresh: async () => {
      const pages = await documents.list()
      set({ pages })
      // Drop tabs whose page disappeared (deleted outside the app).
      const existing = new Set(flattenPages(pages).map((page) => page.relPath))
      const tabs = get().tabs.filter((tab) => existing.has(tab))
      if (tabs.length !== get().tabs.length) set({ tabs })
    },

    openPage: async (relPath) => {
      // Navigating in the current tab: an already-open page just switches to it.
      const { tabs, activeRel } = get()
      const nextTabs = tabs.includes(relPath)
        ? tabs
        : activeRel && tabs.includes(activeRel)
          ? tabs.map((tab) => (tab === activeRel ? relPath : tab))
          : [relPath]
      try {
        await loadPage(relPath, nextTabs)
      } catch {
        // The file vanished between the scan and the read (deleted outside the
        // app, or a stale remembered path). Land on something real instead of
        // leaving an empty window.
        await get().refresh()
        const fallback = firstNote(get().pages)?.relPath
        if (fallback && fallback !== relPath) await get().openPage(fallback)
        else set({ activeRel: null, doc: null })
      }
    },

    openInNewTab: async (relPath) => {
      const { tabs } = get()
      const nextTabs = tabs.includes(relPath) ? tabs : [...tabs, relPath]
      await loadPage(relPath, nextTabs)
    },

    closeTab: async (relPath) => {
      const { tabs, activeRel } = get()
      const index = tabs.indexOf(relPath)
      if (index === -1) return
      const nextTabs = tabs.filter((tab) => tab !== relPath)

      if (relPath !== activeRel) {
        set({ tabs: nextTabs })
        persistTabs(nextTabs, activeRel)
        return
      }
      const nextActive = nextTabs[index] ?? nextTabs[index - 1] ?? null
      if (!nextActive) {
        set({ tabs: [], activeRel: null, doc: null })
        persistTabs([], null)
        return
      }
      await loadPage(nextActive, nextTabs)
    },

    toggleExpanded: (relPath) => {
      set({ expanded: { ...get().expanded, [relPath]: !get().expanded[relPath] } })
    },

    createPage: async (parentRelPath, newTab = false) => {
      const node = await documents.create(parentRelPath, 'Untitled')
      if (parentRelPath) {
        set({ expanded: { ...get().expanded, [parentRelPath]: true } })
      }
      await get().refresh()
      if (newTab) await get().openInNewTab(node.relPath)
      else await get().openPage(node.relPath)
      set({ focusTitle: true })
    },

    createChildPage: async (parentRelPath, title) => {
      // The parent may be about to become a folder (`X.md` → `X/_index.md`).
      // A queued save would write `X.md` again right after the move, leaving a
      // duplicate page behind — exactly what `/page` triggers, since the command
      // is typed seconds after other edits.
      await flushSave()
      const { node, parentRelPath: nextParent } = await documents.createChild(
        parentRelPath,
        title,
      )

      // A note becomes a folder the first time it gets a child; every reference
      // to the old path has to follow it.
      followPath(parentRelPath, nextParent)

      set({ expanded: { ...get().expanded, [nextParent]: true } })
      get().invalidateDerived()
      await get().refresh()
      set({ expanded: { ...get().expanded, [nextParent]: true } })
      return node
    },

    createFolder: async (parentRelPath, title) => {
      const node = await documents.createFolder(parentRelPath, title)
      if (parentRelPath) set({ expanded: { ...get().expanded, [parentRelPath]: true } })
      get().invalidateDerived()
      await get().refresh()
      set({ expanded: { ...get().expanded, [node.relPath]: true } })
    },

    createChildAtEnd: async () => {
      const active = get().activeRel
      if (!active) {
        await get().createPage(null)
        return
      }
      const node = await get().createChildPage(active, 'Untitled')
      if (!node) return
      appendPageLinkAtEnd({ relPath: node.relPath, title: node.title })
    },

    createSubpage: async (parentRelPath) => {
      const node = await get().createChildPage(parentRelPath, 'Untitled')
      if (!node) return
      // The parent file may have gained a heading for the new page; reload it so
      // an open editor does not save the old content back over it.
      if (get().activeRel === parentRelPath.trim()) await get().openPage(parentRelPath.trim())
      await get().openPage(node.relPath)
      set({ focusTitle: true })
    },

    renamePage: async (relPath, title) => {
      // Flush first: the file is about to move, a queued save would recreate it.
      await flushSave()
      const nextRel = await documents.rename(relPath, title)
      get().invalidateDerived()
      followPath(relPath, nextRel)
      await get().refresh()
      const active = get().activeRel
      if (active && isWithin(active, nextRel)) await get().openPage(active)
      return nextRel
    },

    trashPage: async (relPath) => {
      // Flush first, so the last edits are in the trashed copy.
      await flushSave()
      await documents.trash(relPath)
      get().invalidateDerived()
      await get().refresh()
      await get().closeTab(relPath)
      if (get().activeRel === null) {
        const next = firstNote(get().pages)
        if (next) await get().openPage(next.relPath)
      }
    },

    movePage: async (relPath, parentRelPath, index) => {
      await flushSave()
      const nextRel = await documents.move(relPath, parentRelPath, index)
      get().invalidateDerived()
      followPath(relPath, nextRel)
      await get().refresh()
      const active = get().activeRel
      if (active && isWithin(active, nextRel)) await get().openPage(active)
      if (parentRelPath) set({ expanded: { ...get().expanded, [parentRelPath]: true } })
    },

    updateMarkdown: (markdown) => {
      const { doc, activeRel } = get()
      if (!doc || !activeRel || documents.readOnly) return
      set({ doc: { ...doc, markdown }, saveState: 'saving' })
      pendingSave = { relPath: activeRel, content: { frontmatter: doc.frontmatter, markdown } }
      writeDraft(activeRel, markdown)
      if (saveTimer) clearTimeout(saveTimer)
      saveTimer = setTimeout(() => void flushSave(), 600)
    },

    flushSave,

    reloadActive: async () => {
      const { activeRel } = get()
      if (!activeRel) return
      cancelPending()
      await inSaveQueue(async () => {
        const doc = await documents.read(activeRel)
        if (get().activeRel === activeRel) showFromDisk(doc)
      })
    },

    overwriteExternal: async () => {
      const { activeRel } = get()
      if (!activeRel) return
      await inSaveQueue(async () => {
        baseRevisions.set(activeRel, (await documents.read(activeRel)).revision)
      })
      const { doc } = get()
      if (doc?.relPath !== activeRel) return
      set({ conflict: false })
      get().updateMarkdown(doc.markdown)
      await flushSave()
    },

    handleExternal: async () => {
      get().invalidateDerived()
      await get().refresh()
      // In the save queue, so our own save is never mistaken for someone else's.
      await inSaveQueue(async () => {
        const { activeRel } = get()
        if (!activeRel) return
        const latest = await documents.read(activeRel).catch(() => null)
        if (!latest || get().activeRel !== activeRel) return
        if (latest.revision === baseRevisions.get(activeRel)) return
        // Unsaved keystrokes win; the user decides when to take the disk version.
        if (pendingSave || get().conflict) set({ conflict: true })
        else showFromDisk(latest)
      })
    },

    openHistory: async () => {
      const { activeRel } = get()
      if (!activeRel) return
      const entries = await documents.history.list(activeRel)
      set({ historyOpen: true, historyEntries: entries, historyPreview: null })
    },

    closeHistory: () => set({ historyOpen: false, historyPreview: null }),

    previewVersion: async (id) => {
      const { activeRel } = get()
      if (!activeRel) return
      const content = await documents.history.read(activeRel, id)
      set({ historyPreview: { id, content } })
    },

    restoreVersion: async (id) => {
      const { activeRel } = get()
      if (!activeRel) return
      await flushSave()
      await documents.history.restore(activeRel, id)
      const entries = await documents.history.list(activeRel)
      set({ historyEntries: entries, historyPreview: null, historyOpen: false })
      await get().reloadActive()
    },

    setOutline: (items) => set({ outline: items }),

    invalidateDerived: () => set({ structures: {}, docVersion: get().docVersion + 1 }),

    loadStructure: async (relPath) => {
      if (get().structures[relPath] || structureInFlight.has(relPath)) return
      structureInFlight.add(relPath)
      try {
        const structure = extractStructure((await documents.read(relPath)).markdown)
        set({ structures: { ...get().structures, [relPath]: structure } })
      } catch {
        set({ structures: { ...get().structures, [relPath]: { headings: [], anchors: {} } } })
      } finally {
        structureInFlight.delete(relPath)
      }
    },

    setLocale: (locale) => {
      try {
        localStorage.setItem(LOCALE_KEY, locale)
      } catch {
        // ignore
      }
      applyLocaleDocument(locale)
      set({ locale })
    },

    setTextPreset: (preset) => {
      persistTextPreset(preset)
      set({ textPreset: preset })
    },

    toggleSidebar: () => {
      const next = !get().sidebarOpen
      localStorage.setItem('noesis:sidebar', next ? '1' : '0')
      set({ sidebarOpen: next })
    },

    setSidebarWidth: (width) => {
      set({ sidebarWidth: clamp(width, SIDEBAR_MIN, SIDEBAR_MAX) })
      persistLayout(get())
    },

    toggleRail: () => {
      const railOpen = !get().railOpen
      set({ railOpen })
      persistLayout(get())
    },

    setRailWidth: (width) => {
      set({ railWidth: clamp(width, RAIL_MIN, RAIL_MAX) })
      persistLayout(get())
    },

    setRailTab: (id) => {
      set({ railTab: id })
      persistLayout(get())
    },

    toggleOutlineLevel: (level) => {
      const current = get().outlineLevels
      const next = current.includes(level)
        ? current.filter((item) => item !== level)
        : [...current, level].sort()
      // Keep at least one level so the outline never disappears entirely.
      if (next.length === 0) return
      set({ outlineLevels: next })
      persistLayout(get())
    },

    setSettingsOpen: (open) => set({ settingsOpen: open }),

    setKeymap: (keymap) => {
      persistKeymap(keymap)
      set({ keymap })
    },

    resetKeymap: () => {
      const defaults = defaultKeymap()
      persistKeymap(defaults)
      set({ keymap: defaults })
    },

    toggleToc: () => {
      const next = !get().tocOpen
      localStorage.setItem('noesis:tocOpen', next ? '1' : '0')
      set({ tocOpen: next })
    },

    scrollToHeading: (index) => {
      const headings = document.querySelectorAll('.nb-editor h1, .nb-editor h2, .nb-editor h3, .nb-editor h4')
      const target = headings[index]
      target?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    },

    clearFocusTitle: () => set({ focusTitle: false }),

    takeDraft: () => {
      const { draft } = get()
      if (!draft) return
      set({ draft: null })
      get().updateMarkdown(draft.markdown)
      // Tell the editor instance to reload from the new markdown.
      set({ reloadCount: get().reloadCount + 1 })
    },

    dropDraft: () => {
      const { draft } = get()
      if (!draft) return
      localStorage.removeItem(draftKey(draft.relPath))
      set({ draft: null })
    },

    openPalette: (open) => set({ paletteOpen: open }),

    chooseWorkspace: async () => {
      await flushSave()
      const workspace: Workspace | null = await documents.chooseWorkspace()
      if (!workspace) return
      baseRevisions.clear()
      set({
        root: workspace.root,
        workspaceName: workspace.name,
        pages: await documents.list(),
        tabs: [],
        activeRel: null,
        doc: null,
      })
      get().invalidateDerived()
      const target = firstNote(get().pages)
      if (target) await get().openPage(target.relPath)
    },

    setDragging: (relPath) => set({ dragging: relPath }),
    setDropTarget: (target) => set({ dropTarget: target }),
  }))

  return store
}
