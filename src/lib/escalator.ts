import type { EscalatorKind, OpenDataEscalatorCode, StationExit } from '../types'

export const ESCALATOR_LABEL: Record<EscalatorKind, string> = {
  both: '上下行電扶梯',
  up: '向上電扶梯',
  down: '向下電扶梯',
  upMostly: '主要向上（部分時段向下）',
  downMostly: '主要向下（部分時段向上）',
  schedule: '依時段調整運行方向',
  oneway: '單向電扶梯（方向未標示）',
}

export const ESCALATOR_SHORT: Record<EscalatorKind, string> = {
  both: '上下行',
  up: '向上',
  down: '向下',
  upMostly: '主要向上',
  downMostly: '主要向下',
  schedule: '依時段',
  oneway: '單向',
}

export const OPEN_DATA_LABEL: Record<OpenDataEscalatorCode, string> = {
  0: '無電扶梯',
  1: '雙向',
  2: '出站方向',
  3: '入站方向',
  4: '代碼 4（TDX 規格未定義）',
}

/** The open data's escalator code as a phrase for exit cards. */
export const OPEN_DATA_ESCALATOR: Record<OpenDataEscalatorCode, string> = {
  0: '無電扶梯',
  1: '雙向電扶梯',
  2: '出站方向電扶梯',
  3: '入站方向電扶梯',
  4: '有電扶梯（代碼 4，規格未定義）',
}

/**
 * The single symbol used for an exit on the map and in lists.
 * `elevator` = no escalator but an elevator; `none` = neither.
 */
export type ExitSymbol = EscalatorKind | 'elevator' | 'none'

export function exitSymbol(exit: StationExit): ExitSymbol {
  const k = exit.escalators
  if (k.length === 0) return exit.elevator ? 'elevator' : 'none'
  if (k.includes('both')) return 'both'
  return k[0]
}

export type Direction = 'up' | 'down'

/**
 * How well an exit serves a direction of travel:
 *  - yes:    an escalator runs that way all the time
 *  - partly: only at some times of day (主要時段反向 / 依時段調整), or a one-way escalator whose
 *            direction the open data doesn't state
 *  - no:     no escalator runs that way
 */
export type Availability = 'yes' | 'partly' | 'no'

export function availability(exit: StationExit, dir: Direction): Availability {
  const k = exit.escalators
  if (k.includes('both')) return 'yes'
  if (k.includes('oneway')) return 'partly'
  if (dir === 'up') {
    if (k.includes('up') || k.includes('upMostly')) return 'yes'
    if (k.includes('downMostly') || k.includes('schedule')) return 'partly'
  } else {
    if (k.includes('down') || k.includes('downMostly')) return 'yes'
    if (k.includes('upMostly') || k.includes('schedule')) return 'partly'
  }
  return 'no'
}

export type ExitFilter = 'all' | 'up' | 'down' | 'elevator' | 'none'

export const FILTER_LABEL: Record<ExitFilter, string> = {
  all: '全部',
  up: '要往上',
  down: '要往下',
  elevator: '有電梯',
  none: '無電扶梯',
}

export function matchesFilter(exit: StationExit, filter: ExitFilter): boolean {
  switch (filter) {
    case 'all':
      return true
    case 'none':
      return exit.escalators.length === 0
    case 'elevator':
      return exit.elevator
    default:
      return availability(exit, filter) !== 'no'
  }
}

/** Exit ids are numbers ("1", "2A", "M1"), "0" for a station's only exit, or a name ("連通道"). */
const isNamedExit = (id: string) => !/^[A-Z]?\d/.test(id)

export function exitLabel(id: string): string {
  if (id === '0') return '單一出口'
  return isNamedExit(id) ? id : `出口 ${id}`
}

export function exitShortLabel(id: string): string {
  return id === '0' ? '出口' : id
}

/**
 * Notes on the metro website are one token per line ("時段調整：\n06:00-09:00\n向下").
 * Join them into readable lines: "時段調整：06:00-09:00 向下".
 */
export function formatNote(note: string): string {
  const out: string[] = []
  for (const raw of note.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const prev = out.at(-1)
    if (prev === undefined) out.push(line)
    else if (/^向[上下]/.test(line)) out[out.length - 1] = `${prev} ${line}`
    else if (/[，,]$/.test(prev)) out[out.length - 1] = `${prev}${line}`
    else if (prev.endsWith('：') && !line.endsWith('：')) out[out.length - 1] = `${prev}${line}`
    else out.push(line)
  }
  return out.join('\n')
}
