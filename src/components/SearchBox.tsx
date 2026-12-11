import { useId, useMemo, useState } from 'react'
import { STATION_LIST, orderedCodes, textOn } from '../data/network'
import type { Station } from '../types'
import { Icon } from './Icon'

interface SearchBoxProps {
  onSelectStation: (sid: string) => void
}

const normalize = (s: string) => s.trim().toLowerCase().replace(/臺/g, '台').replace(/[\s.\-/]/g, '')

function search(query: string): Station[] {
  const q = normalize(query)
  if (!q) return []
  const scored: { station: Station; score: number }[] = []
  for (const station of STATION_LIST) {
    const name = normalize(station.name)
    const en = normalize(station.nameEn)
    const codes = station.codes.map((c) => c.toLowerCase())
    let score = -1
    if (name === q || codes.includes(q)) score = 0
    else if (name.startsWith(q) || en.startsWith(q)) score = 1
    else if (codes.some((c) => c.startsWith(q))) score = 2
    else if (name.includes(q) || en.includes(q) || normalize(station.subName).includes(q)) score = 3
    if (score >= 0) scored.push({ station, score })
  }
  return scored
    .sort((a, b) => a.score - b.score || a.station.codes[0].localeCompare(b.station.codes[0], 'en', { numeric: true }))
    .slice(0, 8)
    .map((s) => s.station)
}

export default function SearchBox({ onSelectStation }: SearchBoxProps) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const results = useMemo(() => search(query), [query])
  const listId = useId()

  const choose = (station: Station | undefined) => {
    if (!station) return
    onSelectStation(station.sid)
    setQuery('')
    setActive(0)
  }

  return (
    <div className="search">
      <label className="search__field">
        <Icon icon="search" size={17} strokeWidth={2.2} />
        <span className="visually-hidden">搜尋車站</span>
        <input
          type="search"
          value={query}
          placeholder="搜尋車站：台北車站、Ximen、BL12…"
          role="combobox"
          aria-expanded={results.length > 0}
          aria-controls={listId}
          aria-activedescendant={results.length ? `${listId}-${active}` : undefined}
          autoComplete="off"
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setActive((i) => Math.min(i + 1, results.length - 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setActive((i) => Math.max(i - 1, 0))
            } else if (e.key === 'Enter') {
              e.preventDefault()
              choose(results[active])
            } else if (e.key === 'Escape') {
              setQuery('')
            }
          }}
        />
      </label>
      {query.trim() !== '' && (
        <ul className="search__results" id={listId} role="listbox">
          {results.length === 0 && <li className="search__empty">找不到符合的車站</li>}
          {results.map((station, i) => (
            <li
              key={station.sid}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'is-active' : undefined}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                choose(station)
              }}
            >
              <span className="search__codes">
                {orderedCodes(station).map(({ code, line }) => (
                  <span key={code} className="code-chip" style={{ background: line.color, color: textOn(line.color) }}>
                    {code}
                  </span>
                ))}
              </span>
              <span className="search__name">{station.name}</span>
              <span className="search__en">{station.nameEn}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
