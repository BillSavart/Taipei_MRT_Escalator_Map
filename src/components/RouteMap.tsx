import { useEffect, useRef, useState } from 'react'
import {
  CORE_BOUNDS,
  LINE_BY_ID,
  LINE_SVG_PATHS,
  NETWORK_BOUNDS,
  PLACED,
  TRANSFER_SEGMENTS,
  hasExitData,
  lineBounds,
  type PlacedStation,
} from '../data/network'
import { matchesFilter, type ExitFilter } from '../lib/escalator'
import { usePanZoom } from '../lib/usePanZoom'
import type { LabelDir } from '../data/schematic'
import type { LineId, Station } from '../types'
import { Icon } from './Icon'

export type FocusTarget =
  | { kind: 'core' }
  | { kind: 'network' }
  | { kind: 'line'; lineId: LineId }
  | { kind: 'station'; sid: string }

/** A request to move the map; `nonce` makes repeated requests for the same target fire again. */
export type FocusRequest = FocusTarget & { nonce: number }

interface RouteMapProps {
  selectedSid: string | null
  filter: ExitFilter
  focus: FocusRequest | null
  locating: boolean
  onSelectStation: (sid: string) => void
  onLocate: () => void
}

// Lines drawn bottom to top; the light rail lines (no exit data) at the bottom.
const DRAW_ORDER: LineId[] = ['K', 'V', 'MK', 'LB', 'A', 'Y', 'O', 'G', 'BL', 'R', 'BR']

/** Share of a station's exits that match the filter ("all" = exits with an escalator). */
function coverage(station: Station, filter: ExitFilter): number {
  const total = station.exits.length
  if (total === 0) return 0
  const matched = station.exits.filter((e) =>
    filter === 'all' ? e.escalators.length > 0 : matchesFilter(e, filter),
  ).length
  return matched / total
}

function wedge(r: number, fraction: number): string {
  const a = fraction * 2 * Math.PI
  const x = r * Math.sin(a)
  const y = -r * Math.cos(a)
  return `M0 0L0 ${-r}A${r} ${r} 0 ${fraction > 0.5 ? 1 : 0} 1 ${x.toFixed(2)} ${y.toFixed(2)}Z`
}

function labelPlacement(dir: LabelDir, r: number) {
  const d = r * 0.72 + 3
  switch (dir) {
    case 'n':
      return { x: 0, y: -(r + 6), anchor: 'middle' as const }
    case 's':
      return { x: 0, y: r + 16, anchor: 'middle' as const }
    case 'e':
      return { x: r + 5, y: 4.5, anchor: 'start' as const }
    case 'w':
      return { x: -(r + 5), y: 4.5, anchor: 'end' as const }
    case 'ne':
      return { x: d, y: -d - 1, anchor: 'start' as const }
    case 'nw':
      return { x: -d, y: -d - 1, anchor: 'end' as const }
    case 'se':
      return { x: d, y: d + 10, anchor: 'start' as const }
    case 'sw':
      return { x: -d, y: d + 10, anchor: 'end' as const }
  }
}

const LEGEND_TITLE: Record<ExitFilter, string> = {
  all: '圓圈塗色＝有電扶梯的出口比例',
  up: '圓圈塗色＝能搭電扶梯往上的出口比例',
  down: '圓圈塗色＝能搭電扶梯往下的出口比例',
  elevator: '圓圈塗色＝有電梯的出口比例',
  none: '圓圈塗色＝沒有電扶梯的出口比例',
}
const LEGEND_TEXT: [string, string, string] = ['全部出口', '部分出口', '都沒有']

const FILL_COLOR: Record<ExitFilter, string> = {
  all: '#0b7285',
  up: '#0b7285',
  down: '#0b7285',
  elevator: '#6741d9',
  none: '#868e96',
}

export default function RouteMap({ selectedSid, filter, focus, locating, onSelectStation, onLocate }: RouteMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const { view, fitBounds, centerOn, zoomAt, dragged } = usePanZoom(containerRef, 0.12, 3)
  const [legendOpen, setLegendOpen] = useState(false)

  useEffect(() => {
    if (!focus) return
    const animate = focus.nonce !== 0
    switch (focus.kind) {
      case 'core':
        fitBounds(CORE_BOUNDS, { minK: 0.45, padding: 12, animate })
        break
      case 'network':
        fitBounds(NETWORK_BOUNDS, { minK: 0.12, padding: 12, animate })
        break
      case 'line':
        fitBounds(lineBounds(focus.lineId), { maxK: 1.3, padding: 32, animate })
        break
      case 'station': {
        const p = PLACED[focus.sid]
        if (p) centerOn(p.x, p.y, Math.max(view.k, 1.25))
        break
      }
    }
    // Only react to new focus requests, not to every view change.
  }, [focus])

  const placed = Object.values(PLACED)
  // Stations without data first, the selected station last, so the important markers sit on top.
  const rank = (p: PlacedStation) => (p.station.sid === selectedSid ? 2 : hasExitData(p.station) ? 1 : 0)
  placed.sort((a, b) => rank(a) - rank(b))
  const fillColor = FILL_COLOR[filter]

  return (
    <div className="route-map" ref={containerRef}>
      <svg className="route-map__svg" role="img" aria-label="台北捷運示意路線圖">
        <defs>
          <pattern id="rm-grid" width="29" height="29" patternUnits="userSpaceOnUse">
            <circle cx="1" cy="1" r="1" fill="#dfe3e8" />
          </pattern>
        </defs>
        <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
          <rect
            x={NETWORK_BOUNDS.minX - 3000}
            y={NETWORK_BOUNDS.minY - 3000}
            width={NETWORK_BOUNDS.maxX - NETWORK_BOUNDS.minX + 6000}
            height={NETWORK_BOUNDS.maxY - NETWORK_BOUNDS.minY + 6000}
            fill="url(#rm-grid)"
          />

          <g className="rm-lines">
            {DRAW_ORDER.filter((id) => LINE_BY_ID[id]).map((id) => (
              <g key={id} className={id === 'MK' ? 'rm-gondola' : undefined}>
                {id === 'Y' &&
                  LINE_SVG_PATHS[id].map((p, i) => (
                    <path key={`c${i}`} d={p.d} className={`rm-line rm-line--casing${p.ghost ? ' is-ghost' : ''}`} />
                  ))}
                {LINE_SVG_PATHS[id].map((p, i) => (
                  <path key={i} d={p.d} className={`rm-line${p.ghost ? ' is-ghost' : ''}`} stroke={LINE_BY_ID[id].color} />
                ))}
              </g>
            ))}
          </g>

          <g className="rm-transfers">
            {TRANSFER_SEGMENTS.map(({ from: [x1, y1], to: [x2, y2], ghost }, i) => (
              <g key={i} className={ghost ? 'is-ghost' : undefined}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="rm-transfer rm-transfer--outer" />
                <line x1={x1} y1={y1} x2={x2} y2={y2} className="rm-transfer rm-transfer--inner" />
              </g>
            ))}
          </g>

          <g className="rm-stations">
            {placed.map((p) => (
              <StationMarker
                key={p.station.sid}
                placed={p}
                selected={p.station.sid === selectedSid}
                fraction={coverage(p.station, filter)}
                fillColor={fillColor}
                onSelect={() => {
                  if (!dragged.current) onSelectStation(p.station.sid)
                }}
              />
            ))}
          </g>
        </g>
      </svg>

      <div className="map-actions">
        <button type="button" className="map-button" onClick={() => fitBounds(NETWORK_BOUNDS, { minK: 0.12, padding: 12 })}>
          全路網
        </button>
        <button type="button" className="map-button" onClick={onLocate} disabled={locating}>
          <Icon icon="locate" size={16} strokeWidth={2.2} />
          {locating ? '定位中…' : '離我最近的站'}
        </button>
      </div>

      <div className="zoom-controls">
        <button
          type="button"
          className="map-button map-button--icon"
          onClick={() => zoomAt(1.4, undefined, undefined, true)}
          aria-label="放大"
        >
          +
        </button>
        <button
          type="button"
          className="map-button map-button--icon"
          onClick={() => zoomAt(1 / 1.4, undefined, undefined, true)}
          aria-label="縮小"
        >
          −
        </button>
      </div>

      <div className={`legend${legendOpen ? ' is-open' : ''}`}>
        <button
          type="button"
          className="legend__toggle"
          aria-expanded={legendOpen}
          onClick={() => setLegendOpen((v) => !v)}
        >
          {LEGEND_TITLE[filter]}
        </button>
        <ul aria-label="圖例">
          {[1, 0.5, 0].map((f, i) => (
            <li key={f}>
              <svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true">
                <circle r="6.5" fill="#fff" />
                {f > 0 && (f === 1 ? <circle r="6.5" fill={fillColor} /> : <path d={wedge(6.5, f)} fill={fillColor} />)}
                <circle r="6.5" fill="none" stroke="#1f2933" strokeWidth="2" />
              </svg>
              {LEGEND_TEXT[i]}
            </li>
          ))}
          <li className="legend__ghost">
            <svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true">
              <circle r="5" fill="#fff" stroke="#1f2933" strokeWidth="2" opacity="0.35" />
            </svg>
            半透明＝沒有出口資料
          </li>
        </ul>
        <p className="legend__hint">拖曳移動、滾輪或雙指縮放，點車站看各出口</p>
      </div>
    </div>
  )
}

interface StationMarkerProps {
  placed: PlacedStation
  selected: boolean
  fraction: number
  fillColor: string
  onSelect: () => void
}

function StationMarker({ placed, selected, fraction, fillColor, onSelect }: StationMarkerProps) {
  const { station, x, y, label } = placed
  const ghost = !hasExitData(station)
  const interchange = station.lines.length > 1
  const r = ghost ? 5.5 : interchange ? 9 : 7
  const withEscalator = station.exits.filter((e) => e.escalators.length > 0).length
  const withElevator = station.exits.filter((e) => e.elevator).length
  const lp = label ? labelPlacement(label, r) : null

  return (
    <g
      className={`rm-station${selected ? ' is-selected' : ''}${ghost ? ' is-ghost' : ''}`}
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-label={
        ghost
          ? `${station.name}，沒有出口資料`
          : `${station.name}，${station.exits.length} 個出口，${withEscalator} 個有電扶梯，${withElevator} 個有電梯`
      }
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          onSelect()
        }
      }}
    >
      <circle r={r + 12} className="rm-hit" />
      <circle r={r + 5} className="rm-ring" />
      <circle r={r} fill="#fff" />
      {fraction > 0 &&
        (fraction >= 1 ? <circle r={r} fill={fillColor} /> : <path d={wedge(r, fraction)} fill={fillColor} />)}
      <circle r={r} className={`rm-dot${interchange ? ' is-interchange' : ''}`} />
      {lp && (
        <text x={lp.x} y={lp.y} textAnchor={lp.anchor} className="rm-label">
          {station.name}
        </text>
      )}
    </g>
  )
}
