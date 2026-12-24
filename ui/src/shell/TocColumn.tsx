import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { CloseIcon, ListIcon } from './Icons'
import { useApp } from '../store-context'
import { useT } from '../i18n'

/**
 * Outline of the open page, docked to the left of the page body.
 *
 * Styled as the floating panel Notion shows, but pinned in place instead of
 * being a popover: same card, different behaviour.
 */
/**
 * The page a heading links to, read from the rendered document.
 *
 * The outline carries text only, but the editor renders sub-page links as
 * `[data-page-link]` atoms, and both lists walk the headings in the same order.
 */
function headingPageAt(index: number): string | null {
  const headings = document.querySelectorAll<HTMLElement>(
    '.nb-editor h1, .nb-editor h2, .nb-editor h3, .nb-editor h4',
  )
  const element = headings[index]
  const link = element?.querySelector<HTMLElement>('[data-page-link]')
  const rel = link?.getAttribute('data-rel-path')
  return rel ? decodeURIComponent(rel) : null
}

export function TocColumn(): JSX.Element | null {
  const outline = useApp((state) => state.outline)
  const doc = useApp((state) => state.doc)
  const open = useApp((state) => state.tocOpen)
  const toggleToc = useApp((state) => state.toggleToc)
  const scrollToHeading = useApp((state) => state.scrollToHeading)
  const openPage = useApp((state) => state.openPage)
  const t = useT()

  const [activeIndex, setActiveIndex] = useState(-1)
  const frame = useRef<number | null>(null)
  /** The row that was just used to scroll — clicking it again opens its page. */
  const lastClicked = useRef<number | null>(null)

  // Track which heading the reader is currently inside.
  useEffect(() => {
    if (!open) return
    const scroller = document.querySelector('.docscroll')
    if (!scroller) return

    const measure = () => {
      frame.current = null
      const headings = Array.from(
        document.querySelectorAll<HTMLElement>('.nb-editor h1, .nb-editor h2, .nb-editor h3, .nb-editor h4'),
      )
      // A heading counts as "current" once it reaches the upper third — the
      // same lazy feel as Notion's outline.
      const containerTop = scroller.getBoundingClientRect().top
      const threshold = containerTop + scroller.clientHeight * 0.3
      let current = -1
      headings.forEach((heading, index) => {
        if (heading.getBoundingClientRect().top <= threshold) current = index
      })
      setActiveIndex(current)
    }

    const onScroll = () => {
      if (frame.current !== null) return
      frame.current = requestAnimationFrame(measure)
    }

    measure()
    scroller.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      if (frame.current !== null) cancelAnimationFrame(frame.current)
    }
  }, [open, outline, doc?.relPath])

  if (!open) return null

  return (
    <aside className="toc-column">
      <header className="toc__head">
          <span className="toc__title">{t('toc.title')}</span>
          <button className="toc__close" type="button" aria-label={t('toc.collapse')} onClick={toggleToc}>
            <CloseIcon size={12} />
          </button>
        </header>

      <div className="toc__list">
          {!doc && <div className="toc__empty">{t('toc.noPage')}</div>}

          {doc && (
            <button
              type="button"
              className={`toc__item toc__item--h1${activeIndex === -1 ? ' is-active' : ''}`}
              title={doc.title}
              onClick={() =>
                document.querySelector('.docscroll')?.scrollTo({ top: 0, behavior: 'smooth' })
              }
            >
              {doc.title}
            </button>
          )}

          {doc && outline.length === 0 && (
            <div className="toc__empty">{t('toc.empty')}</div>
          )}

          {outline.map((item, index) => (
            <button
              key={`${item.text}-${index}`}
              type="button"
              className={[
                'toc__item',
                `toc__item--h${Math.min(item.level, 4)}`,
                activeIndex === index ? 'is-active' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              title={item.text}
              onClick={() => {
                // The first click scrolls to the heading; clicking the same row
                // again opens the sub-page it points at. Tracking the last
                // click rather than the scroll position keeps this predictable
                // when several short headings fit on screen.
                const target = headingPageAt(index)
                if (target && lastClicked.current === index) {
                  void openPage(target)
                  return
                }
                lastClicked.current = index
                scrollToHeading(index)
              }}
            >
              {item.text}
            </button>
          ))}
      </div>
    </aside>
  )
}

/** Footer affordance to bring the outline back after collapsing it. */
export function TocToggleRow(): JSX.Element | null {
  const t = useT()
  const open = useApp((state) => state.tocOpen)
  const toggleToc = useApp((state) => state.toggleToc)
  if (open) return null
  return (
    <button className="ghostrow" type="button" onClick={toggleToc}>
      <ListIcon size={14} />
      <span>{t('menu.outline')}</span>
    </button>
  )
}
