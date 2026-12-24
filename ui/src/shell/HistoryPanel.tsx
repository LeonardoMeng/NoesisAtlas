import type { JSX } from 'react'
import { ClockIcon, CloseIcon } from './Icons'
import { useApp } from '../store-context'
import { useT } from '../i18n'
import { formatDateTime } from '../shared/i18n'

export function HistoryPanel(): JSX.Element | null {
  const open = useApp((state) => state.historyOpen)
  const entries = useApp((state) => state.historyEntries)
  const preview = useApp((state) => state.historyPreview)
  const closeHistory = useApp((state) => state.closeHistory)
  const previewVersion = useApp((state) => state.previewVersion)
  const restoreVersion = useApp((state) => state.restoreVersion)
  const t = useT()
  const locale = useApp((state) => state.locale)

  if (!open) return null

  return (
    <aside className="history">
      <header className="history__head">
        <ClockIcon size={14} />
        <span className="history__title">{t('history.title')}</span>
        <button className="iconbtn iconbtn--sm" type="button" aria-label={t('history.close')} onClick={closeHistory}>
          <CloseIcon size={12} />
        </button>
      </header>

      <div className="history__list">
        {entries.length === 0 && (
          <div className="history__empty">{t('history.empty')}</div>
        )}
        {entries.map((entry) => (
          <button
            key={entry.id}
            type="button"
            className={`history__row${preview?.id === entry.id ? ' is-active' : ''}`}
            onClick={() => void previewVersion(entry.id)}
          >
            <span>{formatDateTime(locale, entry.ts)}</span>
            <span className="history__size">{Math.max(1, Math.round(entry.bytes / 1024))} KB</span>
          </button>
        ))}
      </div>

      {preview && (
        <div className="history__preview">
          <pre className="history__code">{preview.content.slice(0, 4000)}</pre>
          <div className="history__actions">
            <button
              className="doc-empty__btn"
              type="button"
              onClick={() => void restoreVersion(preview.id)}
            >
              {t('history.restore')}
            </button>
          </div>
        </div>
      )}
    </aside>
  )
}
