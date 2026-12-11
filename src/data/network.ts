import type { Line, LineId, NetworkData, Station } from '../types'
import raw from './network.json'
import { LINE_PATHS, STATION_LAYOUT, TRANSFER_LINKS, UNIT, type LabelDir, type PathPoint } from './schematic'

export const network = raw as unknown as NetworkData

export const LINES: Line[] = network.lines
export const LINE_BY_ID = Object.fromEntries(LINES.map((l) => [l.id, l])) as Record<LineId, Line>
export const STATIONS: Record<string, Station> = network.stations
export const STATION_LIST: Station[] = Object.values(STATIONS)

/** Lines with exit data, shown as tabs (淡海輕軌 / 安坑輕軌 have no exit data and are only drawn on the map). */
export const LINES_WITH_DATA: Line[] = LINES.filter((l) => l.stops.some((s) => STATIONS[s.sid]?.exits.length))

export const hasExitData = (station: Station) => station.exits.length > 0

const STATION_BY_CODE = new Map(STATION_LIST.flatMap((s) => s.codes.map((c) => [c, s] as const)))

/** 台北車站 (BL12 / R10), whose metro exits are M1–M8. */
export const TAIPEI_MAIN_SID = '051'

const LINE_ORDER = new Map(LINES.map((l, i) => [l.id, i]))

/** Station codes ordered like the line list, e.g. 台北車站 → ["R10", "BL12"]. */
export function orderedCodes(station: Station): { code: string; line: Line }[] {
  return station.codes
    .map((code) => {
      const line = LINES.find((l) => l.stops.some((s) => s.code === code && s.sid === station.sid))
      return line ? { code, line } : null
    })
    .filter((x): x is { code: string; line: Line } => x !== null)
    .sort((a, b) => (LINE_ORDER.get(a.line.id) ?? 0) - (LINE_ORDER.get(b.line.id) ?? 0))
}

export const DATA_DATE = new Date(network.generatedAt)

/** Readable text colour on a line colour (dark text on 中和新蘆線 / 環狀線 yellow). */
export function textOn(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16)
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return luminance > 0.6 ? '#1f2933' : '#ffffff'
}

// ---------------------------------------------------------------------------
// Schematic route map

export interface PlacedStation {
  station: Station
  /** Layout key in STATION_LAYOUT (one of the station's codes). */
  key: string
  x: number
  y: number
  label: LabelDir | null
}

/** Schematic position of every station, keyed by sid, in SVG pixels. */
export const PLACED: Record<string, PlacedStation> = {}

for (const station of STATION_LIST) {
  const key = station.codes.find((c) => c in STATION_LAYOUT)
  if (!key) {
    if (import.meta.env.DEV) console.warn(`No schematic position for ${station.name} ${station.codes.join('/')}`)
    continue
  }
  const pos = STATION_LAYOUT[key]
  PLACED[station.sid] = { station, key, x: pos.x * UNIT, y: pos.y * UNIT, label: pos.label }
}

export function pathPoint(p: PathPoint): [number, number] {
  if (typeof p !== 'string') return [p[0] * UNIT, p[1] * UNIT]
  const pos = STATION_LAYOUT[p]
  return [pos.x * UNIT, pos.y * UNIT]
}

export interface LineSvgPath {
  d: string
  /** Runs to or between stations without exit data: drawn semi-transparent. */
  ghost: boolean
}

const codeHasData = (code: string) => {
  const station = STATION_BY_CODE.get(code)
  return station ? hasExitData(station) : false
}

/** Splits a path into runs; a segment is a ghost if the nearest station on either side has no exit data. */
function splitPath(path: PathPoint[]): LineSvgPath[] {
  const pts = path.map(pathPoint)
  const nearest = (from: number, step: 1 | -1) => {
    for (let i = from; i >= 0 && i < path.length; i += step) {
      const p = path[i]
      if (typeof p === 'string') return p
    }
    return null
  }
  const runs: { ghost: boolean; points: [number, number][] }[] = []
  for (let i = 0; i < path.length - 1; i++) {
    const before = nearest(i, -1)
    const after = nearest(i + 1, 1)
    const ghost = !(before && codeHasData(before)) || !(after && codeHasData(after))
    const last = runs.at(-1)
    if (last && last.ghost === ghost) last.points.push(pts[i + 1])
    else runs.push({ ghost, points: [pts[i], pts[i + 1]] })
  }
  return runs.map((r) => ({
    ghost: r.ghost,
    d: r.points.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${y}`).join(''),
  }))
}

export const LINE_SVG_PATHS = Object.fromEntries(
  Object.entries(LINE_PATHS).map(([id, paths]) => [id, paths.flatMap(splitPath)]),
) as Record<LineId, LineSvgPath[]>

export const TRANSFER_SEGMENTS = TRANSFER_LINKS.map(([a, b]) => ({
  from: pathPoint(a),
  to: pathPoint(b),
  ghost: !codeHasData(a) || !codeHasData(b),
}))

export function boundsOf(points: { x: number; y: number }[], margin = UNIT) {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return {
    minX: Math.min(...xs) - margin,
    minY: Math.min(...ys) - margin,
    maxX: Math.max(...xs) + margin,
    maxY: Math.max(...ys) + margin,
  }
}

export const NETWORK_BOUNDS = boundsOf(Object.values(PLACED), UNIT * 1.2)

/** Default view: the dense middle of the network. */
export const CORE_BOUNDS = { minX: -7 * UNIT, minY: -8 * UNIT, maxX: 12.5 * UNIT, maxY: 9 * UNIT }

export function lineBounds(id: LineId) {
  return boundsOf(LINE_BY_ID[id].stops.map((s) => PLACED[s.sid]).filter(Boolean))
}
