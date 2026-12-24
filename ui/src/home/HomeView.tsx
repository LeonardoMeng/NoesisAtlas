import {
  daysBetween,
  dueTasks,
  firstTask,
  joinTopics,
  nextLayer,
  progressPercent,
  suggestTask,
  type LayerMastery,
  type MasteryChecks,
  type Task,
  type Topic,
} from '@noesis/core'
import type { JSX } from 'react'
import { useEffect, useMemo, useState } from 'react'
import { useChat } from '../chat/context'
import { useT } from '../i18n'
import { CheckIcon, ReviewIcon } from '../shell/Icons'
import { useApp } from '../store-context'
import { domainElementId } from './HomePanel'
import { countLayers, groupByDomain, type LayerStatus } from './overview'

const STATUSES: LayerStatus[] = ['unknown', 'learning', 'mastered', 'review']
const BAR_ORDER: LayerStatus[] = ['mastered', 'review', 'learning']
const CHECKS: (keyof MasteryChecks)[] = ['twice', 'forms', 'days', 'clear']

type Practice = (task: Task) => void

function useDayLabel(): (at: string | null) => string {
  const t = useT()
  return (at) => {
    if (at === null) return '—'
    const days = daysBetween(new Date(at), new Date())
    if (days <= 0) return t('home.day.today')
    return days === 1 ? t('home.day.yesterday') : t('home.day.ago', { n: days })
  }
}

export function Cell({ status }: { status: LayerStatus }): JSX.Element {
  const t = useT()
  const label = t(`home.status.${status}`)
  return (
    <span className={`home__cell is-${status}`} role="img" aria-label={label} title={label}>
      {status === 'review' && <ReviewIcon size={14} />}
    </span>
  )
}

function Legend(): JSX.Element {
  const t = useT()
  return (
    <div className="home__legend">
      {STATUSES.map((status) => (
        <span key={status}>
          <Cell status={status} />
          {t(`home.status.${status}`)}
        </span>
      ))}
    </div>
  )
}

function Progress({ topics }: { topics: Topic[] }): JSX.Element {
  const t = useT()
  const counts = countLayers(topics)
  const total = STATUSES.reduce((sum, status) => sum + counts[status], 0)
  return (
    <section>
      <h2>{t('home.title')}</h2>
      <div className="home__card home__progress">
        <div className="home__head">
          <div>
            <span className="home__percent">{Math.round((counts.mastered / total) * 100)}%</span>
            <span className="home__muted">{t('home.masteredOf', { n: counts.mastered, total })}</span>
          </div>
          <Legend />
        </div>
        <div className="home__bar">
          {BAR_ORDER.filter((status) => counts[status] > 0).map((status) => (
            <span
              key={status}
              className={`is-${status}`}
              style={{ width: `${(counts[status] / total) * 100}%` }}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function TaskRow({ task, practice, busy }: { task: Task; practice: Practice; busy: boolean }): JSX.Element {
  const t = useT()
  const dayLabel = useDayLabel()
  const { topic, layer, misconception } = task
  return (
    <div className="home__task">
      <div>
        <div>
          <span className="home__name">{topic.point.title}</span>
          <span className="home__layer">
            {layer} {t(`home.layer.${layer}`)}
          </span>
        </div>
        {(misconception || topic.mastery.lastAt) && (
          <div className="home__muted">
            {misconception?.text ?? t('home.lastPracticed', { when: dayLabel(topic.mastery.lastAt) })}
          </div>
        )}
      </div>
      <button className="doc-empty__btn" type="button" disabled={busy} onClick={() => practice(task)}>
        {t('home.practice')}
      </button>
    </div>
  )
}

function Today({ topics, practice, busy }: { topics: Topic[]; practice: Practice; busy: boolean }): JSX.Element {
  const t = useT()
  const { misconceptions, reviews } = dueTasks(topics)
  const now = new Date()
  const suggestion = suggestTask(topics, now)
  const first = firstTask(topics, now)
  return (
    <section>
      <div className="home__head">
        <div>
          <h2>{t('home.today')}</h2>
          <div className="home__muted">
            {t('home.todaySummary', { misconceptions: misconceptions.length, reviews: reviews.length })}
          </div>
        </div>
        {first && (
          <button className="home__start" type="button" disabled={busy} onClick={() => practice(first)}>
            {t('home.start')}
          </button>
        )}
      </div>
      <div className="home__columns">
        <div className="home__card">
          <h3>{t('home.misconceptions')}</h3>
          {misconceptions.length === 0 && <p className="home__muted">{t('home.noMisconceptions')}</p>}
          {misconceptions.map((task) => (
            <TaskRow key={task.misconception?.id} task={task} practice={practice} busy={busy} />
          ))}
        </div>
        <div className="home__card">
          <h3>{t('home.reviews')}</h3>
          {reviews.length === 0 && (
            <p className="home__muted">{t(suggestion ? 'home.noReviews' : 'home.allDone')}</p>
          )}
          {(reviews.length === 0 && suggestion ? [suggestion] : reviews).map((task) => (
            <TaskRow
              key={`${task.topic.point.id}-${task.layer}`}
              task={task}
              practice={practice}
              busy={busy}
            />
          ))}
        </div>
      </div>
    </section>
  )
}

function NextStage({ next }: { next: LayerMastery | null }): JSX.Element {
  const t = useT()
  if (!next) return <span className="home__next home__muted">{t('home.allMastered')}</span>
  if (next.status === 'review') {
    return (
      <span className="home__next is-review">
        <b>{next.layer}</b>
        <ReviewIcon size={12} />
        {t('home.reviewFirst')}
      </span>
    )
  }
  const percent = progressPercent(next.checks)
  return (
    <span className="home__next">
      <b>{next.layer}</b>
      <span className="home__bar">
        <span className="is-mastered" style={{ width: `${percent}%` }} />
      </span>
      <span className="home__next-percent">{percent}%</span>
    </span>
  )
}

function TopicDetails({ topic, practice, busy }: { topic: Topic; practice: Practice; busy: boolean }): JSX.Element {
  const t = useT()
  const openEvidence = useApp((state) => state.openEvidence)
  const count = useChat(
    (state) => state.evidence.records.filter(({ pointId }) => pointId === topic.point.id).length,
  )
  const next = nextLayer(topic)
  const covers = topic.point.keyPoints?.map((keyPoint) => keyPoint.title).join(' · ')
  return (
    <div className="home__details">
      {next && (
        <div className="home__checks">
          <b>
            {next.layer} {t(`home.layer.${next.layer}`)}
          </b>
          {CHECKS.map((check) => (
            <span key={check} className={next.checks[check] ? 'is-met' : ''}>
              {next.checks[check] ? <CheckIcon size={14} /> : <i />}
              {t(`home.check.${check}`)}
            </span>
          ))}
          <button
            className="doc-empty__btn"
            type="button"
            disabled={busy}
            onClick={() => practice({ topic, layer: next.layer })}
          >
            {t('home.practice')}
          </button>
        </div>
      )}
      {covers && <div className="home__muted">{t('home.covers', { titles: covers })}</div>}
      {count > 0 && (
        <button className="home__link" type="button" onClick={() => openEvidence(topic.point.id)}>
          {t('home.evidence', { n: count })}
        </button>
      )}
    </div>
  )
}

function Matrix({ topics, practice, busy }: { topics: Topic[]; practice: Practice; busy: boolean }): JSX.Element {
  const t = useT()
  const dayLabel = useDayLabel()
  const [openId, setOpenId] = useState<string | null>(null)
  return (
    <section>
      <div className="home__head">
        <h2>{t('home.matrix')}</h2>
        <Legend />
      </div>
      <div className="home__row home__row--head">
        <span>{t('home.topic')}</span>
        {topics[0]?.mastery.layers.map(({ layer }) => (
          <span key={layer} className="home__column">
            <b>{layer}</b>
            {t(`home.layer.${layer}`)}
          </span>
        ))}
        <span className="home__column home__column--next">
          <b>{t('home.next')}</b>
          {t('home.nextHint')}
        </span>
        <span className="home__when">{t('home.last')}</span>
      </div>
      {groupByDomain(topics).map((group) => (
        <div key={group.name ?? ''} id={domainElementId(group.name)} className="home__group">
          <h3 className="home__head">
            {group.name ?? t('home.otherDomain')}
            <span className="home__muted">
              {t('home.masteredOf', {
                n: countLayers(group.topics).mastered,
                total: group.topics.length * 6,
              })}
            </span>
          </h3>
          {group.topics.map((topic) => {
            const { id, title } = topic.point
            const open = openId === id
            return (
              <div key={id}>
                <button
                  className="home__row"
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : id)}
                >
                  <span className="home__title" title={title}>
                    {title}
                  </span>
                  {topic.mastery.layers.map(({ layer, status }) => (
                    <Cell key={layer} status={status} />
                  ))}
                  <NextStage next={nextLayer(topic)} />
                  <span className="home__when">{dayLabel(topic.mastery.lastAt)}</span>
                </button>
                {open && <TopicDetails topic={topic} practice={practice} busy={busy} />}
              </div>
            )
          })}
        </div>
      ))}
    </section>
  )
}

/** What the learner knows, and what to practice today. */
export function HomeView(): JSX.Element {
  const t = useT()
  const root = useApp((state) => state.root)
  const chooseWorkspace = useApp((state) => state.chooseWorkspace)
  const setSection = useApp((state) => state.setSection)
  const points = useChat((state) => state.points)
  const mastery = useChat((state) => state.mastery)
  const model = useChat((state) => state.model)
  const busy = useChat((state) => state.busyId !== null)
  const error = useChat((state) => state.error)
  const refresh = useChat((state) => state.refresh)
  const newChat = useChat((state) => state.newChat)
  const send = useChat((state) => state.send)
  const topics = useMemo(() => joinTopics(points, mastery), [points, mastery])

  useEffect(() => {
    // Reviews become due as days pass, also while the app stays open.
    const update = (): void => void refresh()
    update()
    window.addEventListener('focus', update)
    return () => window.removeEventListener('focus', update)
  }, [refresh])

  const practice: Practice = ({ topic, layer, misconception }) => {
    const { title } = topic.point
    newChat()
    setSection('chat')
    // Without a model, Chat explains what is missing.
    if (!model) return
    void send(
      misconception
        ? t('home.ask.misconception', { topic: title, text: misconception.text })
        : t('home.ask.layer', { topic: title, layer, name: t(`home.layer.${layer}`) }),
    )
  }

  return (
    <main className="main home">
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
          ) : topics.length === 0 ? (
            !error && <div className="home__empty">{t('home.noPoints')}</div>
          ) : (
            <>
              <Progress topics={topics} />
              <Today topics={topics} practice={practice} busy={busy} />
              <Matrix topics={topics} practice={practice} busy={busy} />
            </>
          )}
        </div>
      </div>
    </main>
  )
}
