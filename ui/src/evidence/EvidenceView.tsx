import {
  daysBetween,
  progressPercent,
  type EvidenceRecord,
  type LayerMastery,
  type PointMastery,
  type RetractionScope,
} from '@noesis/core'
import type { JSX } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useChat } from '../chat/context'
import { Cell } from '../home/HomeView'
import { useT } from '../i18n'
import { CheckIcon, ChevronRightIcon, CloseIcon } from '../shell/Icons'
import { formatDay, formatTime } from '../shared/i18n'
import { useApp } from '../store-context'
import {
  evidenceItems,
  FILTERS,
  matchesFilter,
  retractionImpact,
  type EvidenceFilter,
  type EvidenceItem,
} from './history'

function useDay(): (at: string) => string {
  const t = useT()
  const locale = useApp((state) => state.locale)
  return (at) => {
    const now = new Date()
    const date = new Date(at)
    const day = formatDay(locale, date, now)
    const days = daysBetween(date, now)
    if (days === 0) return `${t('home.day.today')} · ${day}`
    return days === 1 ? `${t('home.day.yesterday')} · ${day}` : day
  }
}

function Outcome({ outcome }: { outcome: EvidenceRecord['outcome'] }): JSX.Element {
  const t = useT()
  return (
    <span className={`evidence__outcome is-${outcome}`}>
      <i aria-hidden>
        {outcome === 'correct' && <CheckIcon size={12} />}
        {outcome === 'incorrect' && <CloseIcon size={10} />}
        {outcome === 'partial' && '~'}
        {outcome === 'unknown' && '?'}
      </i>
      {t(`evidence.outcome.${outcome}`)}
    </span>
  )
}

function useLayerLabel(): (layer: LayerMastery) => string {
  const t = useT()
  return ({ status, checks }) =>
    status === 'unknown'
      ? t('home.status.unknown')
      : `${t(`home.status.${status}`)} ${progressPercent(checks)}%`
}

function LayerState({ layer }: { layer: LayerMastery }): JSX.Element {
  const label = useLayerLabel()
  return (
    <span className="evidence__state">
      <Cell status={layer.status} />
      {label(layer)}
    </span>
  )
}

/** Shows what a retraction changes, and makes it only when confirmed. */
function Confirm({
  record,
  scope,
  onClose,
}: {
  record: EvidenceRecord
  scope: RetractionScope
  onClose: () => void
}): JSX.Element {
  const t = useT()
  const history = useChat((state) => state.evidence)
  const retract = useChat((state) => state.retract)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const { layers, cleared, reopened } = useMemo(
    () => retractionImpact(history, record, scope, new Date()),
    [history, record, scope],
  )
  const submit = async (): Promise<void> => {
    if (busy) return
    setBusy(true)
    const done = await retract({ target: record.id, scope, note })
    setBusy(false)
    if (done) onClose()
  }
  return (
    <div className="evidence__confirm">
      <b>{t(`evidence.impact.${scope}`)}</b>
      <ul>
        {layers.map(({ before, after }) => (
          <li key={before.layer}>
            <span className="home__layer">
              {before.layer} {t(`home.layer.${before.layer}`)}
            </span>
            <LayerState layer={before} />
            <span className="home__muted">{t('evidence.becomes')}</span>
            <LayerState layer={after} />
          </li>
        ))}
        {cleared.map(({ id, text }) => (
          <li key={id}>{t('evidence.cleared', { text })}</li>
        ))}
        {reopened.map(({ id, text }) => (
          <li key={id} className="is-warning">
            {t('evidence.reopened', { text })}
          </li>
        ))}
        {layers.length + cleared.length + reopened.length === 0 && <li>{t('evidence.noImpact')}</li>}
      </ul>
      <div className="evidence__actions">
        <input
          className="chatpanel__input"
          value={note}
          placeholder={t('evidence.note')}
          aria-label={t('evidence.note')}
          onChange={(event) => setNote(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) void submit()
          }}
        />
        <button className="home__start" type="button" disabled={busy} onClick={() => void submit()}>
          {t('evidence.confirm')}
        </button>
        <button className="doc-empty__btn" type="button" onClick={onClose}>
          {t('evidence.cancel')}
        </button>
      </div>
    </div>
  )
}

function Details({ item }: { item: EvidenceItem }): JSX.Element {
  const t = useT()
  const day = useDay()
  const locale = useApp((state) => state.locale)
  const setSection = useApp((state) => state.setSection)
  const openChat = useChat((state) => state.openChat)
  const retract = useChat((state) => state.retract)
  const [scope, setScope] = useState<RetractionScope | null>(null)
  const [busy, setBusy] = useState(false)
  const { record, retractions, retracted, misconception, resolvedBy, resolves } = item

  const restore = async (target: string): Promise<void> => {
    setBusy(true)
    await retract({ target, scope: 'record' })
    setBusy(false)
  }
  const context = [
    record.form && t(`evidence.form.${record.form}`),
    t(`evidence.hint.${record.hint}`) + (record.hintNote ? `: ${record.hintNote}` : ''),
  ]

  return (
    <div className="home__details evidence__details">
      <dl>
        <dt>{t('evidence.question')}</dt>
        <dd>{record.question}</dd>
        <dt>{t('evidence.quotes')}</dt>
        <dd>
          {record.quotes.map((quote, index) => (
            <q key={index}>{quote}</q>
          ))}
        </dd>
        <dt>{t('evidence.judgement')}</dt>
        <dd>
          {record.reason}
          <div className="home__muted">{context.filter(Boolean).join(' · ')}</div>
        </dd>
        {misconception && (
          <>
            <dt>{t('evidence.misconception')}</dt>
            <dd>
              {misconception === 'retracted' ? <s>{record.misconception}</s> : record.misconception}
              <div className="home__muted">
                {misconception === 'resolved' && resolvedBy
                  ? t('evidence.resolvedOn', { when: day(resolvedBy.at) })
                  : t(`evidence.misconception.${misconception}`)}
              </div>
            </dd>
          </>
        )}
        {resolves.length > 0 && (
          <>
            <dt>{t('evidence.resolves')}</dt>
            <dd>
              {resolves.map(({ id, misconception: text }) => (
                <div key={id}>{text}</div>
              ))}
            </dd>
          </>
        )}
      </dl>
      {retractions.map(({ id, at, scope: retractedScope, note }) => (
        <div key={id} className="evidence__retraction">
          <span>
            {t(`evidence.retracted.${retractedScope}`, {
              when: `${day(at)} ${formatTime(locale, new Date(at))}`,
            })}
            {note && `: ${note}`}
          </span>
          <button className="doc-empty__btn" type="button" disabled={busy} onClick={() => void restore(id)}>
            {t('evidence.restore')}
          </button>
        </div>
      ))}
      {scope ? (
        <Confirm record={record} scope={scope} onClose={() => setScope(null)} />
      ) : (
        <div className="evidence__actions">
          {!retracted && (
            <button className="doc-empty__btn" type="button" onClick={() => setScope('record')}>
              {t('evidence.retract.record')}
            </button>
          )}
          {!retracted && misconception === 'open' && (
            <button className="doc-empty__btn" type="button" onClick={() => setScope('misconception')}>
              {t('evidence.retract.misconception')}
            </button>
          )}
          <button
            className="home__link"
            type="button"
            onClick={() => {
              void openChat(record.sessionId)
              setSection('chat')
            }}
          >
            {t('evidence.openChat')}
          </button>
        </div>
      )}
    </div>
  )
}

function Tag({ item }: { item: EvidenceItem }): JSX.Element {
  const t = useT()
  const { record, retracted, misconception } = item
  if (retracted) return <span className="home__layer">{t('evidence.tag.retracted')}</span>
  if (misconception) {
    return (
      <span className={`home__layer${misconception === 'open' ? ' is-open' : ''}`}>
        {t(`evidence.tag.misconception.${misconception}`)}
      </span>
    )
  }
  if (record.hint === 'none') return <span />
  return <span className="home__layer">{t(`evidence.hint.${record.hint}`)}</span>
}

function Row({
  item,
  topic,
  open,
  onToggle,
}: {
  item: EvidenceItem
  /** Null when the page already shows only this topic. */
  topic: string | null
  open: boolean
  onToggle: () => void
}): JSX.Element {
  const t = useT()
  const locale = useApp((state) => state.locale)
  const { record, retracted } = item
  return (
    <div className={`evidence__item${retracted ? ' is-retracted' : ''}`}>
      <button className="evidence__row" type="button" aria-expanded={open} onClick={onToggle}>
        <ChevronRightIcon size={12} />
        <Outcome outcome={record.outcome} />
        <span className="evidence__main" title={record.question}>
          {topic !== null && <span className="home__name">{topic}</span>}
          <span className="home__layer">
            {record.layer} {t(`home.layer.${record.layer}`)}
          </span>
          <span className="evidence__question">{record.question}</span>
        </span>
        <Tag item={item} />
        <span className="home__when">{formatTime(locale, new Date(record.at))}</span>
      </button>
      {open && <Details item={item} />}
    </div>
  )
}

function TopicLayers({ mastery }: { mastery: PointMastery }): JSX.Element {
  const t = useT()
  const label = useLayerLabel()
  return (
    <div className="home__card evidence__layers">
      {mastery.layers.map((layer) => (
        <div key={layer.layer}>
          <b>{layer.layer}</b> {t(`home.layer.${layer.layer}`)}
          <Cell status={layer.status} />
          <span className="home__muted">{label(layer)}</span>
        </div>
      ))}
    </div>
  )
}

/** What the teacher recorded, and the way to retract what is wrong. */
export function EvidenceView(): JSX.Element {
  const t = useT()
  const day = useDay()
  const root = useApp((state) => state.root)
  const chooseWorkspace = useApp((state) => state.chooseWorkspace)
  const topicId = useApp((state) => state.evidenceTopic)
  const points = useChat((state) => state.points)
  const mastery = useChat((state) => state.mastery)
  const history = useChat((state) => state.evidence)
  const error = useChat((state) => state.error)
  const refresh = useChat((state) => state.refresh)
  const [filter, setFilter] = useState<EvidenceFilter>('all')
  const [openId, setOpenId] = useState<string | null>(null)

  useEffect(() => void refresh(), [refresh])

  const titles = useMemo(() => new Map(points.map(({ id, title }) => [id, title])), [points])
  const items = useMemo(() => evidenceItems(history), [history])
  const shown = topicId === null ? items : items.filter(({ record }) => record.pointId === topicId)
  const topicMastery = mastery.find(({ pointId }) => pointId === topicId)
  const days = new Map<string, EvidenceItem[]>()
  for (const item of shown) {
    if (!matchesFilter(item, filter)) continue
    const label = day(item.record.at)
    days.set(label, [...(days.get(label) ?? []), item])
  }

  return (
    <main className="main home evidence">
      <div className="home__scroll">
        <div className="home__content">
          {error && <div className="chatview__notice is-error">{error}</div>}
          {root === null ? (
            <div className="home__empty">
              {t('chat.noWorkspace')}
              <button className="doc-empty__btn" type="button" onClick={() => void chooseWorkspace()}>
                {t('page.empty.open')}
              </button>
            </div>
          ) : (
            <>
              <h2>{topicId === null ? t('evidence.title') : (titles.get(topicId) ?? topicId)}</h2>
              <div className="home__muted">{t('evidence.intro')}</div>
              {topicMastery && <TopicLayers mastery={topicMastery} />}
              <div className="evidence__filters">
                {FILTERS.map((id) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                    {t(`evidence.filter.${id}`)} <span>{shown.filter((item) => matchesFilter(item, id)).length}</span>
                  </button>
                ))}
              </div>
              {days.size === 0 && (
                <div className="home__empty">{t(shown.length === 0 ? 'evidence.empty' : 'evidence.noMatch')}</div>
              )}
              {[...days].map(([label, dayItems]) => (
                <section key={label}>
                  <h3>{label}</h3>
                  {dayItems.map((item) => {
                    const { id, pointId } = item.record
                    return (
                      <Row
                        key={id}
                        item={item}
                        topic={topicId === null ? (titles.get(pointId) ?? pointId) : null}
                        open={openId === id}
                        onToggle={() => setOpenId(openId === id ? null : id)}
                      />
                    )
                  })}
                </section>
              ))}
            </>
          )}
        </div>
      </div>
    </main>
  )
}
