import type { JSX } from 'react'
import { findPage } from '../notes'
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  CloseIcon,
  PanelLeftIcon,
  PlusIcon,
} from './Icons'
import { useApp } from '../store-context'
import { useT } from '../i18n'

export function TitleBar(): JSX.Element {
  const readOnly = useApp((state) => state.documents.readOnly)
  const createPage = useApp((state) => state.createPage)
  const toggleSidebar = useApp((state) => state.toggleSidebar)
  const tabs = useApp((state) => state.tabs)
  const pages = useApp((state) => state.pages)
  const activeRel = useApp((state) => state.activeRel)
  const section = useApp((state) => state.section)
  const openPage = useApp((state) => state.openPage)
  const closeTab = useApp((state) => state.closeTab)
  const t = useT()

  return (
    <header className="titlebar">
      <div className="titlebar__left">
        <span className="titlebar__traffic" aria-hidden />
        <button
          className="iconbtn"
          title={t('titlebar.toggleSidebar')}
          aria-label={t('titlebar.toggleSidebar')}
          onClick={toggleSidebar}
        >
          <PanelLeftIcon />
        </button>
        <span className="titlebar__grow" />
        {!readOnly && (
          <button
            className="iconbtn"
            type="button"
            title={t('titlebar.newPage')}
            aria-label={t('titlebar.newPage')}
            onClick={() => void createPage(null)}
          >
            <PlusIcon />
          </button>
        )}
      </div>

      <div className="titlebar__tabs">
        <button className="iconbtn iconbtn--sm" type="button" aria-label={t('titlebar.back')}>
          <ChevronLeftIcon size={16} />
        </button>
        <button className="iconbtn iconbtn--sm" type="button" aria-label={t('titlebar.forward')}>
          <ChevronRightIcon size={16} />
        </button>

        <div className="tabs">
          {tabs.map((relPath) => {
            const page = findPage(pages, relPath)
            const active = section === 'notes' && relPath === activeRel
            return (
              <div
                key={relPath}
                className={`tab${active ? ' tab--active' : ''}`}
                onMouseDown={(event) => {
                  if (event.button === 0) void openPage(relPath)
                }}
              >
                <span className="tab__icon">{page?.icon ?? '📄'}</span>
                <span className="tab__title">{page?.title ?? relPath}</span>
                <button
                  className="tab__close"
                  type="button"
                  aria-label={t('titlebar.closeTab')}
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation()
                    void closeTab(relPath)
                  }}
                >
                  <CloseIcon size={12} />
                </button>
              </div>
            )
          })}
        </div>

        {!readOnly && (
          <button
            className="iconbtn iconbtn--sm"
            type="button"
            aria-label={t('titlebar.newTab')}
            title={t('titlebar.newTab')}
            onClick={() => void createPage(null, true)}
          >
            <PlusIcon size={14} />
          </button>
        )}

        <span className="titlebar__drag" />
      </div>
    </header>
  )
}
