import { useMemo } from 'react'
import type { JSX } from 'react'
import { useApp, useAppStore } from '../store-context'
import { useT } from '../i18n'
import { PANELS } from '../panels/registry'
import { createPanelApi } from '../panels/api'

/**
 * Shell of the right-hand column.
 *
 * Panels come from the registry — this file must never branch on a panel id,
 * otherwise adding a panel means touching the shell.
 */
export function RightRail(): JSX.Element | null {
  const store = useAppStore()
  const open = useApp((state) => state.railOpen)
  const width = useApp((state) => state.railWidth)
  const activeTab = useApp((state) => state.railTab)
  const setRailTab = useApp((state) => state.setRailTab)
  const toggleRail = useApp((state) => state.toggleRail)
  const t = useT()

  const api = useMemo(() => createPanelApi(store), [store])
  const panel = PANELS.find((item) => item.id === activeTab) ?? PANELS[0]

  if (!open) return null
  if (!panel) return null

  return (
    <aside className="panelrail" style={{ width }} data-testid="rail">
      <div className="panelrail__header">
        <div className="panelrail__tabs" role="tablist">
          {PANELS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === panel.id}
              className={`panelrail__tab${item.id === panel.id ? ' is-active' : ''}`}
              onClick={() => setRailTab(item.id)}
            >
              <span className="panelrail__tab-icon" aria-hidden>
                {item.icon}
              </span>
              {t(item.titleKey)}
            </button>
          ))}
        </div>
        <button
          className="iconbtn iconbtn--sm"
          type="button"
          aria-label={t('rail.close')}
          title={t('rail.close')}
          onClick={toggleRail}
        >
          ×
        </button>
      </div>

      <div className="panelrail__body" key={panel.id}>
        <panel.Component api={api} />
      </div>
    </aside>
  )
}
