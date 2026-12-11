import { useMemo } from 'react'
import {
  ESCALATOR_LABEL,
  exitLabel,
  exitShortLabel,
  exitSymbol,
  matchesFilter,
  type ExitFilter,
  type ExitSymbol,
} from '../lib/escalator'
import { symbolBody } from '../lib/icons'
import type { Station, StationExit } from '../types'

interface ExitCompassProps {
  station: Station
  selectedExitId: string | null
  filter: ExitFilter
  onSelectExit: (exitId: string) => void
}

const W = 360
const H = 220
const PAD = 26
const BADGE_H = 24

interface Badge {
  exit: StationExit
  symbol: ExitSymbol
  text: string
  w: number
  /** True position of the exit. */
  ax: number
  ay: number
  /** Badge centre after overlap removal. */
  x: number
  y: number
}

const textWidth = (s: string) => [...s].reduce((sum, ch) => sum + (/[\x20-\x7e]/.test(ch) ? 7.6 : 13), 0)

/** Places exit badges at their real relative positions (north up), then nudges them apart. */
function layout(station: Station): { badges: Badge[]; center: [number, number]; metersPerPx: number } {
  const cos = Math.cos((station.lat * Math.PI) / 180)
  const pts = station.exits.map((exit) => ({
    exit,
    mx: (exit.lon - station.lon) * 111_320 * cos,
    my: -(exit.lat - station.lat) * 110_574,
  }))
  const xs = [0, ...pts.map((p) => p.mx)]
  const ys = [0, ...pts.map((p) => p.my)]
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  const spanX = Math.max(maxX - minX, 60)
  const spanY = Math.max(maxY - minY, 60)
  const scale = Math.min((W - 2 * PAD - 50) / spanX, (H - 2 * PAD - 30) / spanY)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const toScreen = (mx: number, my: number): [number, number] => [W / 2 + (mx - cx) * scale, H / 2 + (my - cy) * scale]

  const badges: Badge[] = pts.map(({ exit, mx, my }) => {
    const [ax, ay] = toScreen(mx, my)
    const text = exitShortLabel(exit.id)
    return { exit, symbol: exitSymbol(exit), text, w: 26 + textWidth(text), ax, ay, x: ax, y: ay }
  })
  const center = toScreen(0, 0)

  // Simple relaxation: push overlapping badges apart, keep them near their true position and inside the box.
  const gap = 4
  for (let iter = 0; iter < 160; iter++) {
    let moved = false
    for (let i = 0; i < badges.length; i++) {
      for (let j = i + 1; j < badges.length; j++) {
        const a = badges[i]
        const b = badges[j]
        const ox = (a.w + b.w) / 2 + gap - Math.abs(a.x - b.x)
        const oy = BADGE_H + gap - Math.abs(a.y - b.y)
        if (ox > 0 && oy > 0) {
          moved = true
          if (ox < oy * 1.6) {
            const dir = a.x === b.x ? (i % 2 ? 1 : -1) : Math.sign(a.x - b.x)
            a.x += (dir * ox) / 2
            b.x -= (dir * ox) / 2
          } else {
            const dir = a.y === b.y ? (i % 2 ? 1 : -1) : Math.sign(a.y - b.y)
            a.y += (dir * oy) / 2
            b.y -= (dir * oy) / 2
          }
        }
      }
    }
    for (const b of badges) {
      // Keep clear of the station marker.
      const ox = b.w / 2 + 8 - Math.abs(b.x - center[0])
      const oy = BADGE_H / 2 + 8 - Math.abs(b.y - center[1])
      if (ox > 0 && oy > 0) {
        if (ox < oy) b.x += Math.sign(b.x - center[0] || 1) * ox
        else b.y += Math.sign(b.y - center[1] || 1) * oy
      }
      b.x += (b.ax - b.x) * 0.02
      b.y += (b.ay - b.y) * 0.02
      b.x = Math.min(W - b.w / 2 - 4, Math.max(b.w / 2 + 4, b.x))
      b.y = Math.min(H - BADGE_H / 2 - 22, Math.max(BADGE_H / 2 + 4, b.y))
    }
    if (!moved && iter > 20) break
  }

  return { badges, center, metersPerPx: 1 / scale }
}

const NICE_METERS = [10, 20, 25, 50, 100, 200, 250, 500, 1000]

export default function ExitCompass({ station, selectedExitId, filter, onSelectExit }: ExitCompassProps) {
  const { badges, center, metersPerPx } = useMemo(() => layout(station), [station])
  const scaleMeters = NICE_METERS.find((m) => m / metersPerPx >= 45) ?? 1000
  const scalePx = scaleMeters / metersPerPx

  // Selected badge last so it draws on top.
  const ordered = [...badges].sort(
    (a, b) => Number(a.exit.id === selectedExitId) - Number(b.exit.id === selectedExitId),
  )

  return (
    <figure className="compass">
      <svg viewBox={`0 0 ${W} ${H}`} className="compass__svg" role="group" aria-label={`${station.name}出口相對位置圖，上方為北`}>
        <rect x="0.5" y="0.5" width={W - 1} height={H - 1} rx="12" className="compass__bg" />

        {/* north arrow */}
        <g transform={`translate(${W - 22} 24)`} className="compass__north">
          <path d="M0 -11 L5 4 L0 1 L-5 4 Z" />
          <text y="17" textAnchor="middle">
            N
          </text>
        </g>

        {/* scale bar */}
        <g transform={`translate(14 ${H - 12})`} className="compass__scale">
          <path d={`M0 -5V0H${scalePx}V-5`} />
          <text x={scalePx + 6} y="0">
            {scaleMeters} 公尺
          </text>
        </g>

        {/* station position */}
        <g transform={`translate(${center[0]} ${center[1]})`} className="compass__station">
          <circle r="6" />
          <circle r="2.2" className="compass__station-core" />
        </g>

        {ordered.map((b) => {
          const displaced = Math.hypot(b.x - b.ax, b.y - b.ay) > 6
          return displaced ? (
            <g key={`l-${b.exit.id}`} className="compass__leader">
              <line x1={b.ax} y1={b.ay} x2={b.x} y2={b.y} />
              <circle cx={b.ax} cy={b.ay} r="2.6" />
            </g>
          ) : null
        })}

        {ordered.map((b) => {
          const selected = b.exit.id === selectedExitId
          const dimmed = !matchesFilter(b.exit, filter)
          const esc =
            (b.exit.escalators.length ? b.exit.escalators.map((k) => ESCALATOR_LABEL[k]).join('、') : '無電扶梯') +
            (b.exit.elevator ? '，有電梯' : '')
          return (
            <g
              key={b.exit.id}
              className={`compass-badge compass-badge--${b.symbol}${selected ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}`}
              transform={`translate(${b.x - b.w / 2} ${b.y - BADGE_H / 2})`}
              role="button"
              tabIndex={0}
              aria-label={`${exitLabel(b.exit.id)}：${esc}`}
              aria-pressed={selected}
              onClick={() => onSelectExit(b.exit.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelectExit(b.exit.id)
                }
              }}
            >
              <rect width={b.w} height={BADGE_H} rx="7" className="compass-badge__bg" />
              <g
                transform="translate(6 5) scale(0.58)"
                className="compass-badge__glyph"
                dangerouslySetInnerHTML={{ __html: symbolBody(b.symbol) }}
              />
              <text x={22} y={16.5} className="compass-badge__text">
                {b.text}
              </text>
              {b.exit.elevator && b.symbol !== 'elevator' && (
                <circle cx={b.w - 1} cy={1} r={4.5} className="compass-badge__elevator" />
              )}
            </g>
          )
        })}
      </svg>
      <figcaption>
        出口相對位置（依官方座標，上方為北）。
        {badges.some((b) => b.exit.elevator && b.symbol !== 'elevator') && (
          <span className="compass__key">
            <span className="compass__key-dot" aria-hidden="true" />
            紫點：電扶梯出口另有電梯
          </span>
        )}
      </figcaption>
    </figure>
  )
}
