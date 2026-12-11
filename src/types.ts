/**
 * Taipei Metro lines (BR R G O BL Y) plus lines run by other operators:
 * LB 三鶯線, A 機場捷運, MK 貓空纜車, V 淡海輕軌, K 安坑輕軌.
 */
export type LineId = 'BR' | 'R' | 'G' | 'O' | 'BL' | 'Y' | 'LB' | 'A' | 'MK' | 'V' | 'K'

/**
 * Escalator direction as shown on Taipei Metro's station pages (出入口型式):
 * - up          電扶梯向上
 * - down        電扶梯向下
 * - upMostly    電扶梯主要時段向上，部分時段向下
 * - downMostly  電扶梯主要時段往下，部分時段向上
 * - schedule    電扶梯依時段調整運行方向
 * - both        向上及向下電扶梯
 * - oneway      open data only: one-way escalator (出站 / 入站) without a stated up/down direction
 */
export type EscalatorKind = 'up' | 'down' | 'upMostly' | 'downMostly' | 'schedule' | 'both' | 'oneway'

/**
 * `Escalator` field of the open data set 臺北捷運車站出入口資料服務 (data.taipei / TDX).
 * TDX spec: 0 沒有, 1 雙向, 2 出站, 3 入站. Value 4 appears in the data but is undocumented.
 */
export type OpenDataEscalatorCode = 0 | 1 | 2 | 3 | 4

export interface OpenDataExit {
  /** Publisher of the record, e.g. "臺北捷運（data.taipei）", "桃園捷運（TDX）". */
  provider: string
  escalator: OpenDataEscalatorCode
  stair: boolean
  elevator: boolean
  updated: string
}

export interface StationExit {
  /** Exit number as printed on signage, e.g. "1", "M1". */
  id: string
  lat: number
  lon: number
  /** True when the source had no coordinates and the station position was used instead. */
  approximatePosition: boolean
  description: string
  note: string
  accessible: boolean
  stairs: boolean
  /** Any source says there is an elevator (see elevatorSource). */
  elevator: boolean
  /** Set when only the website's 出口電梯 text or the open data mentions the elevator. */
  elevatorSource?: 'stationText' | 'openData'
  escalators: EscalatorKind[]
  /** Set when the website's exit flags list no escalator and the kinds come from the open data. */
  escalatorSource?: 'openData'
  openData: OpenDataExit | null
}

export interface Station {
  /**
   * Taipei Metro website station id, e.g. "051" for 台北車站. Stations of other operators use
   * their station code instead ("A1", "LB01", "MK01", "V01", "K01").
   */
  sid: string
  /**
   * Where the exit list comes from: the Taipei Metro website (cross-checked with data.taipei),
   * the TDX open data of another operator, or nothing (station shown without exit data).
   */
  source: 'website' | 'openData' | 'none'
  operator: string
  officialUrl: string | null
  /** Elevator locations as described on the Taipei Metro website (出口電梯 / 月臺電梯), one per line. */
  elevatorInfo: string
  /** The part of `elevatorInfo` about elevators inside the station (hall ↔ platform), one per line. */
  insideElevators: string
  name: string
  nameEn: string
  subName: string
  /** Station codes, e.g. ["BL12", "R10"]. */
  codes: string[]
  lines: LineId[]
  lat: number
  lon: number
  exits: StationExit[]
}

export interface LineStop {
  code: string
  sid: string
}

export interface Line {
  id: LineId
  name: string
  nameEn: string
  color: string
  /** Ordered stops as listed by Taipei Metro (branches such as R22A / G03A included in order). */
  stops: LineStop[]
}

export interface NetworkData {
  generatedAt: string
  lines: Line[]
  stations: Record<string, Station>
}
