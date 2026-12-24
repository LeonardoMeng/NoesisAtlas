import type { JSX } from 'react'
import { ChatPanel } from '../chat/ChatPanel'
import { useChatStore } from '../chat/context'
import { PageTree } from './PageTree'
import { useApp } from '../store-context'
import { useT } from '../i18n'
import { EvidencePanel } from '../evidence/EvidencePanel'
import { HomePanel } from '../home/HomePanel'
import { ChatIcon, FolderIcon, HomeIcon, NoesisMark, PageGlyphIcon, PlusIcon, SearchIcon, SlidersIcon } from './Icons'

export function Sidebar({ width }: { width: number }): JSX.Element {
  const readOnly = useApp((state) => state.documents.readOnly)
  const openPalette = useApp((state) => state.openPalette)
  const openSettings = useApp((state) => state.setSettingsOpen)
  const pages = useApp((state) => state.pages)
  const workspaceName = useApp((state) => state.workspaceName)
  const createChildAtEnd = useApp((state) => state.createChildAtEnd)
  const createFolder = useApp((state) => state.createFolder)
  const section = useApp((state) => state.section)
  const setSection = useApp((state) => state.setSection)
  const hasChat = useChatStore() !== null
  const t = useT()
  // Evidence is a page under Home, not a module of its own.
  const activeModule = section === 'evidence' ? 'home' : section

  const modules = [
    ...(hasChat ? [{ id: 'home' as const, label: t('sidebar.home'), Icon: HomeIcon }] : []),
    { id: 'notes' as const, label: t('sidebar.notes'), Icon: PageGlyphIcon },
    ...(hasChat ? [{ id: 'chat' as const, label: t('sidebar.chat'), Icon: ChatIcon }] : []),
  ]

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar__inner">
        <div className="sidebar__brand">
          <NoesisMark size={26} />
          <span className="sidebar__brand-name">{t('app.name')}</span>
          <button
            type="button"
            className="iconbtn iconbtn--sm sidebar__settings"
            title={t('settings.title')}
            aria-label={t('settings.title')}
            onClick={() => openSettings(true)}
          >
            <SlidersIcon size={14} />
          </button>
        </div>

        <button className="search" type="button" onClick={() => openPalette(true)}>
          <SearchIcon size={16} />
          <span className="search__label">{t('sidebar.search')}</span>
          <kbd className="search__kbd">⌘K</kbd>
        </button>

        <nav className="quicknav">
          {modules.map(({ id, label, Icon }) => (
            <button
              key={id}
              className={`quicknav__item${activeModule === id ? ' is-active' : ''}`}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={activeModule === id}
              onClick={() => setSection(id)}
            >
              <Icon size={15} />
              {activeModule === id && <span>{label}</span>}
            </button>
          ))}
        </nav>

        {section === 'home' && <HomePanel />}
        {section === 'evidence' && <EvidencePanel />}
        {section === 'chat' && <ChatPanel />}
        {section === 'notes' && (
          <div className="sidebar__panel">
            <div className="sidebar__section" title={workspaceName}>
              <span className="sidebar__section-name">{workspaceName || t('sidebar.private')}</span>
              {!readOnly && (
                <span className="sidebar__section-actions">
                  <button
                    type="button"
                    className="iconbtn iconbtn--sm"
                    title={t('tree.newFolder')}
                    onClick={() => void createFolder(null, 'New folder')}
                  >
                    <FolderIcon size={14} />
                  </button>
                  <button
                    type="button"
                    className="iconbtn iconbtn--sm"
                    title={t('tree.newPage')}
                    onClick={() => void createChildAtEnd()}
                  >
                    <PlusIcon size={14} />
                  </button>
                </span>
              )}
            </div>
            <PageTree />
            {pages.length === 0 && <div className="sidebar__hint">{t('sidebar.empty')}</div>}
          </div>
        )}
      </div>
    </aside>
  )
}
