import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import { availableCommands, matchesAccelerator } from './shared/commands'
import { STYLE_COMMAND_PREFIX } from './shared/styles'
import { applyStylePreset, getCurrentEditor, insertAnnotationAtCursor } from './editor/current'
import { Sidebar } from './shell/Sidebar'
import { TitleBar } from './shell/TitleBar'
import { ChatView } from './chat/ChatView'
import { useChatStore } from './chat/context'
import { EvidenceView } from './evidence/EvidenceView'
import { HomeView } from './home/HomeView'
import { MainPane } from './shell/MainPane'
import { RightRail } from './shell/RightRail'
import { Splitter } from './shell/Splitter'
import { SearchPalette } from './shell/SearchPalette'
import { SettingsDialog } from './shell/SettingsDialog'
import type { DesktopShell } from './desktop-shell'
import type { AppStore } from './store'
import { useApp, useAppStore } from './store-context'
import { useT } from './i18n'
import { applyTextPreset } from './typography'

/** One place that knows what each command does, shared by keys and the menu. */
function runCommand(store: AppStore, id: string): void {
  const state = store.getState()
  if (!availableCommands(state.documents.readOnly).some((command) => command.id === id)) return
  switch (id) {
    case 'new-page':
      void state.createPage(null)
      break
    case 'new-tab':
      void state.createPage(null, true)
      break
    case 'close-tab':
      if (state.activeRel) void state.closeTab(state.activeRel)
      break
    case 'new-subpage':
      if (state.activeRel) void state.createSubpage(state.activeRel)
      break
    case 'open-workspace':
      void state.chooseWorkspace()
      break
    case 'search':
      state.openPalette(true)
      break
    case 'toggle-sidebar':
      state.toggleSidebar()
      break
    case 'toggle-outline':
      state.toggleToc()
      break
    case 'toggle-rail':
      state.toggleRail()
      break
    case 'insert-annotation':
      insertAnnotationAtCursor(getCurrentEditor())
      break
    case 'settings':
      state.setSettingsOpen(true)
      break
    default:
      if (id.startsWith(STYLE_COMMAND_PREFIX)) {
        applyStylePreset(id.slice(STYLE_COMMAND_PREFIX.length))
      }
      break
  }
}

export function App({ shell }: { shell?: DesktopShell }): JSX.Element {
  const store = useAppStore()
  const documents = useApp((state) => state.documents)
  const chatStore = useChatStore()
  const section = useApp((state) => state.section)
  const root = useApp((state) => state.root)
  const boot = useApp((state) => state.boot)
  const sidebarOpen = useApp((state) => state.sidebarOpen)
  const sidebarWidth = useApp((state) => state.sidebarWidth)
  const railOpen = useApp((state) => state.railOpen)
  const railWidth = useApp((state) => state.railWidth)
  const setSidebarWidth = useApp((state) => state.setSidebarWidth)
  const setRailWidth = useApp((state) => state.setRailWidth)
  const t = useT()
  const keymap = useApp((state) => state.keymap)
  const locale = useApp((state) => state.locale)
  const textPreset = useApp((state) => state.textPreset)
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    applyTextPreset(textPreset)
  }, [textPreset])

  useEffect(() => shell?.onFullscreen(setFullscreen), [shell])

  useEffect(() => {
    void boot()
  }, [boot])

  // Chats and knowledge points belong to the open folder.
  useEffect(() => void chatStore?.getState().reload(), [chatStore, root])

  // Files changed outside the app (vim, git, Finder) → refresh tree/content.
  useEffect(() => documents.watch(() => void store.getState().handleExternal()), [documents, store])

  useEffect(() => shell?.onCommand((id) => runCommand(store, id)), [shell, store])

  // The native menu can switch the language, and shows it and the shortcuts.
  useEffect(() => shell?.onLocale((next) => store.getState().setLocale(next)), [shell, store])
  useEffect(() => shell?.setLocale(locale), [shell, locale])
  useEffect(() => shell?.setKeymap(keymap), [shell, keymap])

  useEffect(() => {
    // Don't let a switch away from the window lose the last keystrokes.
    const flush = () => void store.getState().flushSave()
    window.addEventListener('blur', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('blur', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [store])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typingInField =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
      if (typingInField) return

      for (const command of availableCommands(documents.readOnly)) {
        const accelerator = keymap[command.id]
        if (accelerator && matchesAccelerator(accelerator, event)) {
          event.preventDefault()
          runCommand(store, command.id)
          return
        }
      }
      if (event.key === 'Escape') store.getState().openPalette(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [keymap, documents, store])

  return (
    <div
      className={`app${sidebarOpen ? '' : ' is-collapsed'}${fullscreen ? ' is-fullscreen' : ''}`}
      // The titlebar's left block mirrors the sidebar, so it has to follow the
      // dragged width rather than the theme default.
      style={{ '--nb-sidebar-width': `${sidebarWidth}px` } as React.CSSProperties}
    >
      <TitleBar />
      <div className="workspace">
        <Sidebar width={sidebarOpen ? sidebarWidth : 0} />
        {sidebarOpen && (
          <Splitter
            value={sidebarWidth}
            min={200}
            max={380}
            label={t('rail.resizeSidebar')}
            onChange={setSidebarWidth}
            onReset={() => setSidebarWidth(240)}
          />
        )}
        {section === 'home' && <HomeView />}
        {section === 'evidence' && <EvidenceView />}
        {section === 'notes' && <MainPane />}
        {section === 'chat' && <ChatView />}
        {section === 'notes' && railOpen && (
          <Splitter
            value={railWidth}
            min={280}
            max={560}
            invert
            label={t('rail.resizeRail')}
            onChange={setRailWidth}
            onReset={() => setRailWidth(340)}
          />
        )}
        {section === 'notes' && <RightRail />}
      </div>
      <SearchPalette />
      <SettingsDialog />
    </div>
  )
}
