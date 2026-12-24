import { useEffect, useState } from 'react'
import type { JSX } from 'react'
import { useApp } from '../store-context'
import { useT } from '../i18n'
import type { AnnotationItem, PanelApi } from './types'

export function AnnotationsPanel({ api }: { api: PanelApi }): JSX.Element {
  const t = useT()
  const readOnly = useApp((state) => state.documents.readOnly)
  const activeRel = useApp((state) => state.activeRel)
  const reloadCount = useApp((state) => state.reloadCount)
  const [items, setItems] = useState<AnnotationItem[]>([])

  useEffect(() => {
    const refresh = () => setItems(api.annotations.list())
    refresh()
    const unsubscribe = api.editor.subscribe(refresh)
    return unsubscribe
    // Re-collect when the open page changes.
  }, [api, activeRel, reloadCount])

  const run = (action: () => boolean): void => {
    if (action()) setItems(api.annotations.list())
  }

  return (
    <div className="panel-list">
      {items.length === 0 ? (
        <div className="panel-empty">{t('panel.annotations.empty')}</div>
      ) : (
        <>
          <div className="panel-count">{t('panel.annotations.count', { n: items.length })}</div>
          {items.map((item) => (
            <div
              key={`${item.anchor ?? 'orphan'}-${item.index}`}
              className={`panel-card${item.orphan ? ' is-orphan' : ''}`}
            >
              <button
                type="button"
                className="panel-card__main"
                onClick={() => {
                  if (item.anchor) {
                    void api.editor.reveal({ relPath: activeRel ?? '', blockId: item.anchor })
                  }
                }}
              >
                <span className="panel-card__title">{item.title}</span>
                {item.orphan && (
                  <span className="panel-card__badge">{t('panel.annotations.orphan')}</span>
                )}
                <span className="panel-card__body">{item.preview}</span>
              </button>

              {item.orphan && !readOnly && (
                <div className="panel-card__actions">
                  {item.canReanchor && (
                    <button
                      type="button"
                      className="panel-action"
                      onClick={() => run(() => api.annotations.reanchor(item.index))}
                    >
                      {t('panel.annotations.reanchor')}
                    </button>
                  )}
                  <button
                    type="button"
                    className="panel-action panel-action--danger"
                    onClick={() => run(() => api.annotations.remove(item.index))}
                  >
                    {t('panel.annotations.delete')}
                  </button>
                </div>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  )
}
