import type { JSX } from 'react'
import { PageTree } from './PageTree'
import { useApp } from '../store-context'
import { useT } from '../i18n'
import { FolderIcon, HomeIcon, NoesisMark, PlusIcon, SearchIcon } from './Icons'

export function Sidebar({ width }: { width: number }): JSX.Element {
  const readOnly = useApp((state) => state.documents.readOnly)
  const openPalette = useApp((state) => state.openPalette)
  const pages = useApp((state) => state.pages)
  const workspaceName = useApp((state) => state.workspaceName)
  const createChildAtEnd = useApp((state) => state.createChildAtEnd)
  const createFolder = useApp((state) => state.createFolder)
  const t = useT()

  return (
    <aside className="sidebar" style={{ width }}>
      <div className="sidebar__inner">
        <div className="sidebar__brand">
          <NoesisMark size={26} />
          <span className="sidebar__brand-name">{t('app.name')}</span>
        </div>

        <button className="search" type="button" onClick={() => openPalette(true)}>
          <SearchIcon size={16} />
          <span className="search__label">{t('sidebar.search')}</span>
          <kbd className="search__kbd">⌘K</kbd>
        </button>

        {/* One entry per module; Chat joins here. */}
        <nav className="quicknav">
          <button className="quicknav__item is-active" type="button" title={t('sidebar.home')} aria-pressed>
            <HomeIcon size={15} />
            <span>{t('sidebar.home')}</span>
          </button>
        </nav>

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
      </div>
    </aside>
  )
}
