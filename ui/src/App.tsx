import type { JSX } from 'react'
import { useEffect, useState } from 'react'
import { availableCommands, matchesAccelerator } from './shared/commands'
import { STYLE_COMMAND_PREFIX } from './shared/styles'
import { applyStylePreset, getCurrentEditor, insertAnnotationAtCursor } from './editor/current'
import { Sidebar } from './shell/Sidebar'
import { TitleBar } from './shell/TitleBar'
import { MainPane } from './shell/MainPane'
import { RightRail } from './shell/RightRail'
import { Splitter } from './shell/Splitter'
import { SearchPalette } from './shell/SearchPalette'
import { SettingsDialog } from './shell/SettingsDialog'
import { useApp } from './store'
import { useT } from './i18n'
import { applyTextPreset } from './typography'

/** One place that knows what each command does, shared by keys and the menu. */
function runCommand(id: string): void {
  if (!availableCommands(window.api.readOnly).some((command) => command.id === id)) return
  const state = useApp.getState()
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

export function App(): JSX.Element {
  const boot = useApp((state) => state.boot)
  const sidebarOpen = useApp((state) => state.sidebarOpen)
  const sidebarWidth = useApp((state) => state.sidebarWidth)
  const railOpen = useApp((state) => state.railOpen)
  const railWidth = useApp((state) => state.railWidth)
  const setSidebarWidth = useApp((state) => state.setSidebarWidth)
  const setRailWidth = useApp((state) => state.setRailWidth)
  const t = useT()
  const keymap = useApp((state) => state.keymap)
  const textPreset = useApp((state) => state.textPreset)
  const [fullscreen, setFullscreen] = useState(false)

  useEffect(() => {
    applyTextPreset(textPreset)
  }, [textPreset])

  useEffect(() => window.api.app.onFullscreen(setFullscreen), [])

  useEffect(() => {
    void boot()
  }, [boot])

  useEffect(() => {
    // Files changed outside the app (vim, git, Finder) → refresh tree/content.
    return window.api.workspace.onChanged((paths) => {
      void useApp.getState().handleExternal(paths)
    })
  }, [])

  useEffect(() => {
    return window.api.app.onCommand((id) => runCommand(id))
  }, [])

  // Menu → "View → Language" switches the renderer, which owns the state.
  useEffect(() => {
    return window.api.app.onLocale((locale) => useApp.getState().setLocale(locale))
  }, [])

  // Keep the native menu's accelerator labels in sync with the user's keymap.
  useEffect(() => {
    void window.api.app.setKeymap(keymap)
  }, [keymap])

  useEffect(() => {
    // Don't let a switch away from the window lose the last keystrokes.
    const flush = () => void useApp.getState().flushSave()
    window.addEventListener('blur', flush)
    document.addEventListener('visibilitychange', flush)
    return () => {
      window.removeEventListener('blur', flush)
      document.removeEventListener('visibilitychange', flush)
    }
  }, [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      const typingInField =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA'
      if (typingInField) return

      for (const command of availableCommands(window.api.readOnly)) {
        const accelerator = keymap[command.id]
        if (accelerator && matchesAccelerator(accelerator, event)) {
          event.preventDefault()
          runCommand(command.id)
          return
        }
      }
      if (event.key === 'Escape') useApp.getState().openPalette(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [keymap])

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
        <MainPane />
        {railOpen && (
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
        <RightRail />
      </div>
      <SearchPalette />
      <SettingsDialog />
    </div>
  )
}
