import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import { ChevronRightIcon, ClockIcon, SlidersIcon } from './Icons'
import { useApp } from '../store-context'
import { useT } from '../i18n'
import { LOCALES } from '../shared/i18n'
import { TEXT_PRESETS, type TextPresetId } from '../typography'

/**
 * Page overflow menu ("⋯"): a flat list whose "外观与布局" entry opens a
 * flyout panel to the left, the way Notion does it (no in-place navigation).
 */
export function PageMenu(): JSX.Element {
  const [open, setOpen] = useState(false)
  const [submenu, setSubmenu] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  const readOnly = useApp((state) => state.documents.readOnly)
  const tocOpen = useApp((state) => state.tocOpen)
  const toggleToc = useApp((state) => state.toggleToc)
  const openHistory = useApp((state) => state.openHistory)
  const outlineLevels = useApp((state) => state.outlineLevels)
  const toggleOutlineLevel = useApp((state) => state.toggleOutlineLevel)
  const railOpen = useApp((state) => state.railOpen)
  const toggleRail = useApp((state) => state.toggleRail)
  const textPreset = useApp((state) => state.textPreset)
  const setTextPreset = useApp((state) => state.setTextPreset)

  const t = useT()
  const locale = useApp((state) => state.locale)
  const setLocale = useApp((state) => state.setLocale)
  const presets = Object.entries(TEXT_PRESETS) as [TextPresetId, (typeof TEXT_PRESETS)[TextPresetId]][]

  useEffect(() => {
    if (!open) return
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
        setSubmenu(false)
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    return () => window.removeEventListener('mousedown', onPointerDown)
  }, [open])

  return (
    <div className="pagemenu" ref={containerRef}>
      <button
        className={`iconbtn iconbtn--sm${open ? ' is-active' : ''}`}
        type="button"
        aria-label={t('page.more')}
        onClick={() => {
          setOpen((value) => !value)
          setSubmenu(false)
        }}
      >
        <span className="pagemenu__dots">⋯</span>
      </button>

      {open && (
        <div className="pagemenu__panel" onMouseLeave={() => setSubmenu(false)}>
          <button
            className="pagemenu__item"
            type="button"
            onMouseEnter={() => setSubmenu(true)}
            onClick={() => setSubmenu(true)}
          >
            <SlidersIcon size={14} />
            <span className="pagemenu__label">{t('menu.appearance')}</span>
            <ChevronRightIcon size={13} />
          </button>

          {!readOnly && (
            <>
              <div className="pagemenu__sep" />

              <button
                className="pagemenu__item"
                type="button"
                onClick={() => {
                  setOpen(false)
                  void openHistory()
                }}
              >
                <ClockIcon size={14} />
                <span className="pagemenu__label">{t('menu.versionHistory')}</span>
              </button>
            </>
          )}

          {submenu && (
            <div className="pagemenu__sub">
              <div className="pagemenu__subtitle">{t('menu.appearance')}</div>
              <button
                className="pagemenu__item"
                type="button"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={toggleToc}
                aria-pressed={tocOpen}
              >
                <span className="pagemenu__label">{t('menu.outline')}</span>
                <span className={`switch${tocOpen ? ' is-on' : ''}`} aria-hidden />
              </button>

              <button
                className="pagemenu__item"
                type="button"
                onMouseDown={(event) => event.stopPropagation()}
                onClick={toggleRail}
                aria-pressed={railOpen}
              >
                <span className="pagemenu__label">{t('menu.rightRail')}</span>
                <span className={`switch${railOpen ? ' is-on' : ''}`} aria-hidden />
              </button>

              <div className="pagemenu__row">
                <span className="pagemenu__label">{t('menu.outlineLevels')}</span>
                <div className="segmented">
                  {[1, 2, 3].map((level) => (
                    <button
                      key={level}
                      type="button"
                      className={`segmented__item${outlineLevels.includes(level) ? ' is-active' : ''}`}
                      aria-pressed={outlineLevels.includes(level)}
                      onClick={() => toggleOutlineLevel(level)}
                    >
                      H{level}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pagemenu__row">
                <span className="pagemenu__label">{t('menu.fontSize')}</span>
                <div className="segmented">
                  {presets.map(([id, preset]) => (
                    <button
                      key={id}
                      type="button"
                      className={`segmented__item${textPreset === id ? ' is-active' : ''}`}
                      aria-pressed={textPreset === id}
                      onClick={() => setTextPreset(id)}
                    >
                      {t(preset.labelKey)}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pagemenu__row">
                <span className="pagemenu__label">{t('menu.language')}</span>
                <div className="segmented">
                  {LOCALES.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`segmented__item${locale === item.id ? ' is-active' : ''}`}
                      aria-pressed={locale === item.id}
                      onClick={() => setLocale(item.id)}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
