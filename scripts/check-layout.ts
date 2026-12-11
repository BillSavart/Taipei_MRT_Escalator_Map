/**
 * Sanity checks for the hand-drawn route map in src/data/schematic.ts:
 *  - every station in network.json has exactly one position, and every position is a real station;
 *  - every path segment is horizontal, vertical or 45°;
 *  - every stop of a line lies on one of the line's paths;
 *  - no two stations are drawn on top of each other.
 *
 *   npm run check:layout
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { LINE_PATHS, STATION_LAYOUT, type PathPoint } from '../src/data/schematic.ts'
import type { NetworkData } from '../src/types.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const net = JSON.parse(readFileSync(path.join(ROOT, 'src/data/network.json'), 'utf8')) as NetworkData
const stations = Object.values(net.stations)
const problems: string[] = []
const EPS = 1e-9
const MIN_GAP = 0.6

for (const st of stations) {
  const keys = st.codes.filter((c) => c in STATION_LAYOUT)
  if (keys.length !== 1) problems.push(`${st.name} ${st.codes.join('/')}: ${keys.length} positions`)
}
const allCodes = new Set(stations.flatMap((s) => s.codes))
for (const k of Object.keys(STATION_LAYOUT)) if (!allCodes.has(k)) problems.push(`unknown station code ${k}`)

const pos = (p: PathPoint): [number, number] | null =>
  typeof p === 'string' ? (STATION_LAYOUT[p] ? [STATION_LAYOUT[p].x, STATION_LAYOUT[p].y] : null) : p

for (const [lineId, paths] of Object.entries(LINE_PATHS)) {
  for (const p of paths) {
    for (let i = 1; i < p.length; i++) {
      const a = pos(p[i - 1])
      const b = pos(p[i])
      if (!a || !b) {
        problems.push(`${lineId}: unknown point ${JSON.stringify(a ? p[i] : p[i - 1])}`)
        continue
      }
      const dx = Math.abs(b[0] - a[0])
      const dy = Math.abs(b[1] - a[1])
      if (dx > EPS && dy > EPS && Math.abs(dx - dy) > EPS) {
        problems.push(`${lineId}: ${JSON.stringify(p[i - 1])} → ${JSON.stringify(p[i])} is not octilinear`)
      }
    }
  }
  const line = net.lines.find((l) => l.id === lineId)
  if (!line) {
    problems.push(`paths for unknown line ${lineId}`)
    continue
  }
  const sidOf = (code: string) => stations.find((s) => s.codes.includes(code))?.sid
  const onPath = new Set(paths.flat().filter((p): p is string => typeof p === 'string').map(sidOf))
  for (const stop of line.stops) if (!onPath.has(stop.sid)) problems.push(`${lineId}: ${stop.code} is not on a path`)
}

const entries = Object.entries(STATION_LAYOUT)
for (let i = 0; i < entries.length; i++) {
  for (let j = i + 1; j < entries.length; j++) {
    const [ka, a] = entries[i]
    const [kb, b] = entries[j]
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    if (d < MIN_GAP) problems.push(`${ka} and ${kb} are only ${d.toFixed(2)} apart`)
  }
}

if (problems.length) {
  console.error(`Layout problems:\n  ${problems.join('\n  ')}`)
  process.exit(1)
}
console.log(`Layout OK: ${entries.length} stations on ${Object.keys(LINE_PATHS).length} lines`)
