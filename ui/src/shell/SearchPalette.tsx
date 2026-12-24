import type { JSX } from 'react'
import { useEffect, useRef, useState } from 'react'
import type { SearchHit } from '../documents'
import { SearchIcon } from './Icons'
import { useApp } from '../store-context'
import { useT } from '../i18n'

export function SearchPalette(): JSX.Element | null {
  const open = useApp((state) => state.paletteOpen)
  const openPalette = useApp((state) => state.openPalette)
  const documents = useApp((state) => state.documents)
  const openPage = useApp((state) => state.openPage)
  const t = useT()

  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<SearchHit[]>([])
  const [hitsQuery, setHitsQuery] = useState<string | null>(null)
  const [cursor, setCursor] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) {
      setQuery('')
      setHits([])
      setHitsQuery(null)
      setCursor(0)
      return
    }
    inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    const timer = setTimeout(async () => {
      const result = await documents.search(query)
      if (cancelled) return
      setHits(result)
      setHitsQuery(query)
      setCursor(0)
    }, 100)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, open, documents])

  if (!open) return null

  /**
   * Results lag the input by the debounce; make sure Enter never opens a page
   * from the previous query.
   */
  const resolveHits = async (): Promise<SearchHit[]> => {
    if (hitsQuery === query) return hits
    const fresh = await documents.search(query)
    setHits(fresh)
    setHitsQuery(query)
    return fresh
  }

  const choose = async (hit: SearchHit | undefined) => {
    if (!hit) return
    openPalette(false)
    await openPage(hit.relPath)
  }

  const chooseCursor = async () => {
    const list = await resolveHits()
    await choose(list[Math.min(cursor, list.length - 1)])
  }

  return (
    <div className="palette" role="dialog" aria-modal onClick={() => openPalette(false)}>
      <div className="palette__panel" onClick={(event) => event.stopPropagation()}>
        <div className="palette__field">
          <SearchIcon size={15} />
          <input
            ref={inputRef}
            className="palette__input"
            value={query}
            placeholder={t('search.placeholder')}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                openPalette(false)
              } else if (event.key === 'ArrowDown') {
                event.preventDefault()
                setCursor((index) => Math.min(index + 1, hits.length - 1))
              } else if (event.key === 'ArrowUp') {
                event.preventDefault()
                setCursor((index) => Math.max(index - 1, 0))
              } else if (event.key === 'Enter') {
                void chooseCursor()
              }
            }}
          />
          <kbd className="palette__kbd">{t('search.escape')}</kbd>
        </div>

        <div className="palette__results">
          {hits.map((hit, index) => (
            <button
              key={hit.relPath}
              type="button"
              className={`palette__row${index === cursor ? ' is-active' : ''}`}
              onMouseEnter={() => setCursor(index)}
              onClick={() => void choose(hit)}
            >
              <span className="palette__icon">{hit.icon ?? '📄'}</span>
              <span className="palette__text">
                <span className="palette__title">{hit.title}</span>
                {hit.snippet && <span className="palette__snippet">{hit.snippet}</span>}
              </span>
            </button>
          ))}
          {hits.length === 0 && <div className="palette__empty">{t('search.empty')}</div>}
        </div>
      </div>
    </div>
  )
}
