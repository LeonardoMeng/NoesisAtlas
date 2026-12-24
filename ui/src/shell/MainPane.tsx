import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { pageTrail } from '../notes'
import { StarIcon } from './Icons'
import { PageEditor } from '../editor/PageEditor'
import { HistoryPanel } from './HistoryPanel'
import { PageMenu } from './PageMenu'
import { TocColumn } from './TocColumn'
import { useApp } from '../store-context'
import { useT } from '../i18n'
import { formatEdited } from '../shared/i18n'

export function MainPane(): JSX.Element {
  const readOnly = useApp((state) => state.documents.readOnly)
  const doc = useApp((state) => state.doc)
  const pages = useApp((state) => state.pages)
  const activeRel = useApp((state) => state.activeRel)
  const saveState = useApp((state) => state.saveState)
  const updateMarkdown = useApp((state) => state.updateMarkdown)
  const renamePage = useApp((state) => state.renamePage)
  const createPage = useApp((state) => state.createPage)
  const chooseWorkspace = useApp((state) => state.chooseWorkspace)
  const reloadCount = useApp((state) => state.reloadCount)
  const conflict = useApp((state) => state.conflict)
  const reloadActive = useApp((state) => state.reloadActive)
  const overwriteExternal = useApp((state) => state.overwriteExternal)
  const draft = useApp((state) => state.draft)
  const takeDraft = useApp((state) => state.takeDraft)
  const dropDraft = useApp((state) => state.dropDraft)
  const setOutline = useApp((state) => state.setOutline)
  const focusTitle = useApp((state) => state.focusTitle)
  const clearFocusTitle = useApp((state) => state.clearFocusTitle)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const [blockCount, setBlockCount] = useState(0)
  const t = useT()
  const locale = useApp((state) => state.locale)

  // A freshly created page starts with the title selected, Notion-style.
  useEffect(() => {
    if (!focusTitle) return
    const element = titleRef.current
    if (!element) return
    element.focus()
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    clearFocusTitle()
  }, [focusTitle, clearFocusTitle, activeRel])

  const trail = activeRel ? pageTrail(pages, activeRel) : []

  return (
    <main className="main">
      <header className="pageheader">
        <div className="crumbs">
          {trail.map((node) => (
            <span key={node.relPath} className="crumbs__fragment">
              <span className="crumbs__item">
                <span className="crumbs__icon">{node.icon ?? '📄'}</span>
                <span>{node.title}</span>
              </span>
              <span className="crumbs__sep">/</span>
            </span>
          ))}
          {doc && (
            <span className="crumbs__item crumbs__item--current">
              <span>{doc.title}</span>
            </span>
          )}
        </div>

        <div className="pageheader__actions">
          {doc && (
            <span className="meta">
              {saveState === 'saving' ? t('page.saving') : formatEdited(locale, doc.mtime)}
            </span>
          )}
          <button className="iconbtn iconbtn--sm" type="button" aria-label={t('page.favorite')}>
            <StarIcon size={14} />
          </button>
          <PageMenu />
        </div>

      </header>

      {draft && (
        <div className="banner">
          <span>{t('banner.draft')}</span>
          <button className="banner__action" type="button" onClick={takeDraft}>
            {t('banner.restoreDraft')}
          </button>
          <button className="banner__action" type="button" onClick={dropDraft}>
            {t('banner.discard')}
          </button>
        </div>
      )}

      {conflict && (
        <div className="banner">
          <span>{t('banner.external')}</span>
          <button className="banner__action" type="button" onClick={() => void reloadActive()}>
            {t('banner.loadDisk')}
          </button>
          <button className="banner__action" type="button" onClick={() => void overwriteExternal()}>
            {t('banner.keepMine')}
          </button>
        </div>
      )}

      <div className="main-body">
        <TocColumn />

        {doc ? (
          <div className="docscroll">
          <article className="doc">
            <h1
              ref={titleRef}
              key={doc.relPath}
              className="doc__title"
              contentEditable={!readOnly}
              suppressContentEditableWarning
              spellCheck={false}
              onBlur={(event) => {
                const next = event.currentTarget.textContent?.trim() ?? ''
                if (next && next !== doc.title) void renamePage(doc.relPath, next)
              }}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  event.currentTarget.blur()
                }
              }}
            >
              {doc.title}
            </h1>
            <PageEditor
              relPath={doc.relPath}
              reloadCount={reloadCount}
              markdown={doc.markdown}
              onChange={updateMarkdown}
              onBlocks={setBlockCount}
              onOutline={setOutline}
            />
          </article>
        </div>
        ) : (
          <div className="docscroll">
            <div className="doc-empty">
            <div className="doc-empty__title">{t('page.empty.title')}</div>
            <div className="doc-empty__actions">
              {!readOnly && (
                <button className="doc-empty__btn" type="button" onClick={() => void createPage(null)}>
                  {t('page.empty.new')}
                </button>
              )}
              <button className="doc-empty__btn" type="button" onClick={() => void chooseWorkspace()}>
                {t('page.empty.open')}
              </button>
            </div>
            </div>
          </div>
        )}
      </div>

      <HistoryPanel />

      <div className="rail" aria-hidden>
        {Array.from({ length: blockCount }, (_, index) => (
          <span key={index} className={`rail__mark${index === 0 ? ' rail__mark--active' : ''}`} />
        ))}
      </div>
    </main>
  )
}
