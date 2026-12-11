import type { CSSProperties } from 'react'
import { LINE_BY_ID, STATIONS, orderedCodes, textOn } from '../data/network'
import { exitSymbol, matchesFilter, type ExitFilter, type ExitSymbol } from '../lib/escalator'
import type { LineId, LineStop } from '../types'
import { SymbolIcon } from './Icon'

interface LineDiagramProps {
  lineId: LineId
  selectedSid: string | null
  filter: ExitFilter
  onSelectStation: (sid: string) => void
}

const SUMMARY_ORDER: ExitSymbol[] = ['both', 'up', 'down', 'upMostly', 'downMostly', 'schedule', 'oneway', 'elevator', 'none']

/** Branch stops (R22A 新北投, G03A 小碧潭, O50–O54 蘆洲支線, V26–V28 藍海線) are drawn indented. */
function isBranch(stop: LineStop): boolean {
  if (/^[A-Z]+\d+A$/.test(stop.code)) return true
  const o = stop.code.match(/^O(\d+)$/)
  if (o && Number(o[1]) >= 50) return true
  const v = stop.code.match(/^V(\d+)$/)
  return v !== null && Number(v[1]) >= 26
}

function branchNote(lineId: LineId, stop: LineStop, prev: LineStop | undefined): string | null {
  if (!isBranch(stop) || (prev && isBranch(prev))) return null
  if (lineId === 'O') return '蘆洲支線（自大橋頭 O12 分歧）'
  if (stop.code === 'R22A') return '新北投支線（自北投 R22 分歧）'
  if (stop.code === 'G03A') return '小碧潭支線（自七張 G03 分歧）'
  if (lineId === 'V') return '藍海線（自濱海沙崙 V09 分歧）'
  return '支線'
}

export default function LineDiagram({ lineId, selectedSid, filter, onSelectStation }: LineDiagramProps) {
  const line = LINE_BY_ID[lineId]
  // Main line first, then branches (R22A, G03A, O50–O54) as their own segment.
  const orderedStops = [...line.stops.filter((s) => !isBranch(s)), ...line.stops.filter(isBranch)]
  const noData = line.stops.every((s) => STATIONS[s.sid].exits.length === 0)

  return (
    <section className="line-diagram" style={{ '--line-color': line.color } as CSSProperties}>
      <header className="line-diagram__header">
        <span className="line-badge" style={{ background: line.color, color: textOn(line.color) }}>
          {line.id}
        </span>
        <div>
          <h2>{line.name}</h2>
          <p>
            {line.nameEn} · {line.stops.length} 站
          </p>
        </div>
      </header>

      {noData && <p className="callout callout--muted line-diagram__note">這條路線目前沒有公開的出口資料。</p>}

      <ol className="line-diagram__stops">
        {orderedStops.map((stop, i) => {
          const station = STATIONS[stop.sid]
          const counts = new Map<ExitSymbol, number>()
          for (const exit of station.exits) {
            const sym = exitSymbol(exit)
            counts.set(sym, (counts.get(sym) ?? 0) + 1)
          }
          const matching = station.exits.filter((e) => matchesFilter(e, filter)).length
          const withEscalator = station.exits.filter((e) => e.escalators.length > 0).length
          const withElevator = station.exits.filter((e) => e.elevator).length
          const transfers = orderedCodes(station).filter((c) => c.line.id !== lineId)
          const note = branchNote(lineId, stop, orderedStops[i - 1])
          const branch = isBranch(stop)

          return (
            <li key={stop.code} className={branch ? 'is-branch' : undefined}>
              {note && <div className="line-diagram__branch-note">{note}</div>}
              <button
                type="button"
                className={`stop${stop.sid === selectedSid ? ' is-selected' : ''}`}
                onClick={() => onSelectStation(stop.sid)}
              >
                <span className="stop__rail" aria-hidden="true">
                  <span className={`stop__dot${transfers.length ? ' is-interchange' : ''}`} />
                </span>
                <span className="stop__code">{stop.code}</span>
                <span className="stop__names">
                  <span className="stop__name">
                    {station.name}
                    {transfers.map((t) => (
                      <span
                        key={t.code}
                        className="code-chip"
                        style={{ background: t.line.color, color: textOn(t.line.color) }}
                        title={`轉乘${t.line.name}`}
                      >
                        {t.code}
                      </span>
                    ))}
                  </span>
                  <span className="stop__en">{station.nameEn}</span>
                </span>
                <span
                  className="stop__summary"
                  aria-label={`${station.exits.length} 個出口，${withEscalator} 個有電扶梯，${withElevator} 個有電梯`}
                >
                  {station.exits.length === 0 ? null : filter === 'all' ? (
                    SUMMARY_ORDER.filter((sym) => counts.get(sym)).map((sym) => (
                      <span key={sym} className={`mini mini--${sym}`}>
                        <SymbolIcon symbol={sym} size={12} strokeWidth={3} />
                        {counts.get(sym)}
                      </span>
                    ))
                  ) : (
                    <span className={`match-count${matching ? '' : ' is-zero'}`}>
                      {matching}/{station.exits.length}
                    </span>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
