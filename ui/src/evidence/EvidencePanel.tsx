import type { JSX } from 'react'
import { useChat } from '../chat/context'
import { HomeNav } from '../home/HomePanel'
import { useT } from '../i18n'
import { useApp } from '../store-context'

/** The sidebar while Evidence is open: show one topic, or all. */
export function EvidencePanel(): JSX.Element {
  const t = useT()
  const points = useChat((state) => state.points)
  const records = useChat((state) => state.evidence.records)
  const topicId = useApp((state) => state.evidenceTopic)
  const openEvidence = useApp((state) => state.openEvidence)

  return (
    <div className="chatpanel">
      <HomeNav />
      <div className="sidebar__section">{t('evidence.byTopic')}</div>
      <button
        className={`chatpanel__row${topicId === null ? ' is-active' : ''}`}
        type="button"
        onClick={() => openEvidence(null)}
      >
        <span className="chatpanel__title">{t('evidence.allTopics')}</span>
      </button>
      {points.map(({ id, title }) => (
        <button
          key={id}
          className={`chatpanel__row${topicId === id ? ' is-active' : ''}`}
          type="button"
          title={title}
          onClick={() => openEvidence(id)}
        >
          <span className="chatpanel__title">{title}</span>
          <span className="chatpanel__count">{records.filter(({ pointId }) => pointId === id).length}</span>
        </button>
      ))}
    </div>
  )
}
