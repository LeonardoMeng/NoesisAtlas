import { joinTopics } from '@noesis/core'
import type { JSX } from 'react'
import { useMemo } from 'react'
import { useChat } from '../chat/context'
import { useT } from '../i18n'
import { HomeIcon, ListIcon, ReviewIcon } from '../shell/Icons'
import { useApp } from '../store-context'
import { countLayers, groupByDomain } from './overview'

export const domainElementId = (name: string | null): string => `home-domain-${name ?? ''}`

/** The two pages under Home. */
export function HomeNav(): JSX.Element {
  const t = useT()
  const section = useApp((state) => state.section)
  const setSection = useApp((state) => state.setSection)
  const openEvidence = useApp((state) => state.openEvidence)
  const count = useChat((state) => state.evidence.records.length)
  return (
    <>
      <button
        className={`chatpanel__row${section === 'home' ? ' is-active' : ''}`}
        type="button"
        onClick={() => setSection('home')}
      >
        <HomeIcon size={15} />
        <span className="chatpanel__title">{t('home.title')}</span>
      </button>
      <button
        className={`chatpanel__row${section === 'evidence' ? ' is-active' : ''}`}
        type="button"
        onClick={() => openEvidence(null)}
      >
        <ListIcon size={15} />
        <span className="chatpanel__title">{t('evidence.title')}</span>
        <span className="chatpanel__count">{count}</span>
      </button>
    </>
  )
}

/** The sidebar while Home is open: jump to a domain in the matrix. */
export function HomePanel(): JSX.Element {
  const t = useT()
  const points = useChat((state) => state.points)
  const mastery = useChat((state) => state.mastery)
  const groups = useMemo(() => groupByDomain(joinTopics(points, mastery)), [points, mastery])

  return (
    <div className="chatpanel">
      <HomeNav />
      <div className="sidebar__section">{t('home.domains')}</div>
      {groups.map(({ name, topics }) => {
        const { review } = countLayers(topics)
        return (
          <button
            key={name ?? ''}
            className="chatpanel__row"
            type="button"
            onClick={() => document.getElementById(domainElementId(name))?.scrollIntoView({ behavior: 'smooth' })}
          >
            <span className="chatpanel__title">{name ?? t('home.otherDomain')}</span>
            {review > 0 && (
              <span className="home__due" title={t('home.status.review')}>
                <ReviewIcon size={12} />
                {review}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
