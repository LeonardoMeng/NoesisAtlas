import type { JSX } from 'react'
import { useMemo } from 'react'
import { useChat } from '../chat/context'
import { useT } from '../i18n'
import { ReviewIcon } from '../shell/Icons'
import { countLayers, groupByDomain, joinTopics } from './overview'

export const domainElementId = (name: string | null): string => `home-domain-${name ?? ''}`

/** The sidebar while Home is open: jump to a domain in the matrix. */
export function HomePanel(): JSX.Element {
  const t = useT()
  const points = useChat((state) => state.points)
  const mastery = useChat((state) => state.mastery)
  const groups = useMemo(() => groupByDomain(joinTopics(points, mastery)), [points, mastery])

  return (
    <div className="chatpanel">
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
