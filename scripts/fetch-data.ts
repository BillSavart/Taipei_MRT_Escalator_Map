/**
 * Builds src/data/network.json from public sources.
 *
 *   node scripts/fetch-data.ts            # use cached responses in .cache/ when present
 *   node scripts/fetch-data.ts --refresh  # re-download everything
 *
 * Sources
 *  1. Taipei Metro station pages (web.metro.taipei, 出口資訊): lines, stations, exits, exit coordinates
 *     and per-exit escalator direction (向上 / 向下 / 上下行 / 依時段…).
 *  2. data.taipei open data 臺北捷運車站出入口資料服務: the `Escalator` code (0 無 / 1 雙向 / 2 出站 / 3 入站).
 *  3. TDX open data (Rail/Metro/StationExit): 環狀線 (NTMC) exits, which data.taipei doesn't cover, and the
 *     lines of other operators: 三鶯線 (NTMC), 機場捷運 (TYMC), 貓空纜車 (TRTCMG).
 *     TDX now requires an API key, so the responses are kept in data-raw/tdx/.
 *
 * An exit has an escalator / elevator if any source says so: the website's per-exit flags, the
 * station's 出口電梯 text on the website, or the open data. Exits where only the text or the open
 * data says so are marked (escalatorSource / elevatorSource), since the open data sometimes counts
 * facilities between the hall and the platform. Elevators inside the station (月臺電梯 …) are also
 * kept as their own list.
 *     Refresh them with `--refresh-tdx` and TDX_CLIENT_ID / TDX_CLIENT_SECRET set.
 *  4. 淡海輕軌 / 安坑輕軌 have no exit data anywhere; their stations are listed below (LIGHT_RAIL)
 *     so the route map can show them.
 *
 * Requires Node.js >= 22.18 (runs TypeScript directly via type stripping).
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import type {
  EscalatorKind,
  Line,
  LineId,
  NetworkData,
  OpenDataEscalatorCode,
  OpenDataExit,
  Station,
  StationExit,
} from '../src/types.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const CACHE_DIR = path.join(ROOT, '.cache')
const OUT_FILE = path.join(ROOT, 'src/data/network.json')
const TDX_DIR = path.join(ROOT, 'data-raw/tdx')

const METRO_API = 'https://web.metro.taipei/apis/metrostationapi/'
const OPEN_DATA_EXITS_CSV =
  'https://data.taipei/api/dataset/19a3a425-1b95-4e72-a1c4-9eadaef52fc9/resource/c6582350-0d86-437f-b912-29486f4c00a6/download'

const USER_AGENT = 'taipei-mrt-escalator-map-data-script/1.0'
const REQUEST_GAP_MS = 350

const args = new Set(process.argv.slice(2))
const REFRESH = args.has('--refresh')
const REFRESH_TDX = args.has('--refresh-tdx')

const LINE_COLORS: Record<LineId, string> = {
  BR: '#C48C31',
  R: '#E3002C',
  G: '#008659',
  O: '#F8B61C',
  BL: '#0070BD',
  Y: '#FFDB00',
  LB: '#6FBBE3',
  A: '#8246AF',
  MK: '#7AB648',
  V: '#E4572E',
  K: '#B79A6E',
}

const TRTC_OPERATOR = '臺北捷運'

/** Lines of other operators with exit data on TDX. */
const TDX_LINES: Array<{
  id: LineId
  operator: string
  tdxOperator: string
  /** Keep only these station codes from the operator's data (NTMC also publishes 環狀線). */
  codePrefix: string
  name: string
  nameEn: string
  officialUrl: string
}> = [
  {
    id: 'LB',
    operator: '新北捷運',
    tdxOperator: 'NTMC',
    codePrefix: 'LB',
    name: '三鶯線',
    nameEn: 'Sanying Line',
    officialUrl: 'https://www.ntmetro.com.tw/',
  },
  {
    id: 'A',
    operator: '桃園捷運',
    tdxOperator: 'TYMC',
    codePrefix: 'A',
    name: '機場捷運',
    nameEn: 'Taoyuan Airport MRT',
    officialUrl: 'https://www.tymetro.com.tw/',
  },
  {
    id: 'MK',
    operator: '臺北捷運（貓空纜車）',
    tdxOperator: 'TRTCMG',
    codePrefix: 'MK',
    name: '貓空纜車',
    nameEn: 'Maokong Gondola',
    officialUrl: 'https://www.gondola.taipei/',
  },
]

/** Light rail lines: no exit data published, stations listed for the route map only. Source: operator / Wikipedia. */
const LIGHT_RAIL: Array<{ id: LineId; name: string; nameEn: string; operator: string; officialUrl: string; stops: Array<[string, string, string]> }> = [
  {
    id: 'V',
    name: '淡海輕軌',
    nameEn: 'Danhai LRT',
    operator: '新北捷運',
    officialUrl: 'https://www.ntmetro.com.tw/',
    stops: [
      ['V01', '紅樹林', 'Hongshulin'],
      ['V02', '竿蓁林', 'Ganzhenlin'],
      ['V03', '淡金鄧公', 'Danjin Denggong'],
      ['V04', '淡江大學', 'Tamkang University'],
      ['V05', '淡金北新', 'Danjin Beixin'],
      ['V06', '新市一路', 'Xinshi 1st Rd.'],
      ['V07', '淡水行政中心', 'Tamsui District Office'],
      ['V08', '濱海義山', 'Binhai Yishan'],
      ['V09', '濱海沙崙', 'Binhai Shalun'],
      ['V10', '淡海新市鎮', 'Danhai New Town'],
      ['V11', '崁頂', 'Kanding'],
      // 藍海線 (branches off at V09 濱海沙崙)
      ['V28', '台北海洋大學', 'Taipei University of Marine Technology'],
      ['V27', '沙崙', 'Shalun'],
      ['V26', '淡水漁人碼頭', "Tamsui Fisherman's Wharf"],
    ],
  },
  {
    id: 'K',
    name: '安坑輕軌',
    nameEn: 'Ankeng LRT',
    operator: '新北捷運',
    officialUrl: 'https://www.ntmetro.com.tw/',
    stops: [
      ['K01', '雙城', 'Shuangcheng'],
      ['K02', '玫瑰中國城', 'Rose China Town'],
      ['K03', '台北小城', 'Taipei Xiaocheng'],
      ['K04', '耕莘安康院區', 'Cardinal Tien Hospital An Kang Branch'],
      ['K05', '景文科大', 'Jinwen University of Science and Technology'],
      ['K06', '安康', 'Ankang'],
      ['K07', '陽光運動公園', 'Sunshine Sports Park'],
      ['K08', '新和國小', 'Xinhe Elementary School'],
      ['K09', '十四張', 'Shisizhang'],
    ],
  },
]

// ---------------------------------------------------------------------------
// HTTP helpers

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function request(url: string, init: RequestInit = {}, attempt = 1): Promise<Response> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`)
    return res
  } catch (err) {
    if (attempt >= 4) throw new Error(`Request failed: ${url}: ${(err as Error).message}`)
    await sleep(1000 * attempt)
    return request(url, init, attempt + 1)
  }
}

async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const file = path.join(CACHE_DIR, `${key}.json`)
  if (!REFRESH && existsSync(file)) return JSON.parse(await readFile(file, 'utf8')) as T
  const value = await load()
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify(value))
  await sleep(REQUEST_GAP_MS)
  return value
}

async function metroApi<T>(endpoint: string, body: Record<string, string>): Promise<T> {
  const res = await request(METRO_API + endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  return (await res.json()) as T
}

// ---------------------------------------------------------------------------
// TDX (https://tdx.transportdata.tw/)

interface TdxExit {
  StationID: string
  StationName: { Zh_tw: string; En: string }
  ExitID: string
  ExitName: { Zh_tw: string; En: string }
  ExitPosition: { PositionLon: number; PositionLat: number }
  LocationDescription: string
  Stair: boolean
  Escalator: number
  Elevator: boolean
  UpdateTime: string
}

let tdxToken: string | null | undefined

async function getTdxToken(): Promise<string | null> {
  if (tdxToken !== undefined) return tdxToken
  const id = process.env.TDX_CLIENT_ID
  const secret = process.env.TDX_CLIENT_SECRET
  if (!id || !secret) return (tdxToken = null)
  const res = await request('https://tdx.transportdata.tw/auth/realms/TDXConnect/protocol/openid-connect/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: secret }),
  })
  return (tdxToken = ((await res.json()) as { access_token: string }).access_token)
}

/** Reads data-raw/tdx/<endpoint>-<operator>.json, downloading it first with --refresh-tdx. */
async function tdx<T>(endpoint: string, operator: string): Promise<T> {
  const file = path.join(TDX_DIR, `${endpoint}-${operator}.json`)
  if (!REFRESH_TDX && existsSync(file)) return JSON.parse(await readFile(file, 'utf8')) as T
  const token = await getTdxToken()
  const url = `https://tdx.transportdata.tw/api/basic/v2/Rail/Metro/${endpoint}/${operator}?%24format=JSON`
  const res = await fetch(url, {
    headers: { 'User-Agent': USER_AGENT, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    signal: AbortSignal.timeout(30_000),
  })
  if (!res.ok) {
    throw new Error(
      `TDX ${endpoint}/${operator}: HTTP ${res.status}. TDX requires an API key: set TDX_CLIENT_ID and TDX_CLIENT_SECRET (free at https://tdx.transportdata.tw/).`,
    )
  }
  const value = (await res.json()) as T
  await mkdir(TDX_DIR, { recursive: true })
  await writeFile(file, JSON.stringify(value, null, 1))
  await sleep(REQUEST_GAP_MS)
  return value
}

// ---------------------------------------------------------------------------
// Taipei Metro website API types (only the fields used here)

interface MenuLineStation {
  LineID: string
  StationLabel: string
  StationName: string
  StationSubName: string
  SID: string
}
interface MenuLine {
  LineID: string
  LineField: string
  LineName: string
  LineStations: MenuLineStation[]
}
interface StationDetail {
  stationInfo: {
    Label: string
    Name: string
    SubName: string
    StationCoordinates?: { Latitude: string; Longitude: string }
    Elevator?: string
  }
  stationExitInfoList: Array<{
    ExitNO: string
    Disabled: string
    Type1: string
    Type2: string
    Type3: string
    Type4: string
    Type5: string
    Type6: string
    Type7: string
    Type8: string
    Describe: string
    Note: string
    ExitCoordinates?: { Latitude: string; Longitude: string }
  }>
}

// ---------------------------------------------------------------------------
// Normalisers

/** "O7" -> "O07", "r22a" -> "R22A" */
function normalizeCode(code: string): string {
  const m = code.trim().toUpperCase().match(/^([A-Z]+)(\d+)([A-Z]?)$/)
  return m ? `${m[1]}${m[2].padStart(2, '0')}${m[3]}` : code.trim().toUpperCase()
}

/** "出口01" -> "1", "m1" -> "M1", "單一出口" -> "0" (open data numbers single exits as 0) */
function normalizeExitId(id: string): string {
  const s = id.trim().toUpperCase().replace(/^出口\s*/, '')
  if (s === '單一出口' || s === '') return '0'
  return /^\d+$/.test(s) ? String(Number(s)) : s
}

function toNumber(value: string | undefined): number | null {
  if (value === undefined) return null
  const n = Number.parseFloat(value)
  return Number.isFinite(n) && n !== 0 ? n : null
}

function stripTags(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n')
}

const round = (n: number) => Math.round(n * 1e6) / 1e6

// ---------------------------------------------------------------------------
// Open data CSV (data.taipei) — quoting is unusual: "'R10,BL12'" and "'{'台北車站M5','Taipei Main Station Exit M5'}'"

function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else inQuotes = false
      } else field += c
    } else if (c === '"') inQuotes = true
    else if (c === ',') {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''))
}

const unquote = (s: string) => s.trim().replace(/^'+|'+$/g, '')

interface OpenDataRow {
  codes: string[]
  /** Station name parsed from ExitName, e.g. "頂埔" from "頂埔站出口1", "台北車站" from "台北車站M5". */
  stationName: string
  exitId: string
  data: OpenDataExit
}

async function loadOpenData(): Promise<OpenDataRow[]> {
  const text = await cached('open-data-exits', async () => {
    const res = await request(OPEN_DATA_EXITS_CSV)
    return (await res.text()).replace(/^\uFEFF/, '')
  })
  const [header, ...rows] = parseCsv(text)
  const col = (name: string) => {
    const i = header.findIndex((h) => h.trim() === name)
    if (i < 0) throw new Error(`Open data CSV: column ${name} not found (header: ${header.join(',')})`)
    return i
  }
  const iStation = col('StationID')
  const iExit = col('ExitID')
  const iName = col('ExitName')
  const iStair = col('Stair')
  const iEsc = col('Escalator')
  const iElev = col('Elevator')
  const iUpdate = col('UpdateTime')

  return rows.map((r) => {
    const escalator = Number(unquote(r[iEsc]))
    if (![0, 1, 2, 3, 4].includes(escalator)) {
      console.warn(`  ! unexpected Escalator value "${r[iEsc]}" in row ${r.join(',')}`)
    }
    const zhExitName = r[iName].match(/'([^',{}]+)'/)?.[1] ?? ''
    return {
      codes: unquote(r[iStation]).split(',').map(normalizeCode),
      stationName: zhExitName.replace(/出口\w*$/, '').replace(/M\d+$/, ''),
      exitId: normalizeExitId(unquote(r[iExit])),
      data: {
        provider: `${TRTC_OPERATOR}（data.taipei）`,
        escalator: escalator as OpenDataEscalatorCode,
        stair: unquote(r[iStair]) === '1',
        elevator: unquote(r[iElev]) === '1',
        updated: unquote(r[iUpdate]),
      },
    }
  })
}

// ---------------------------------------------------------------------------

function escalatorKinds(e: StationDetail['stationExitInfoList'][number]): EscalatorKind[] {
  const kinds: EscalatorKind[] = []
  if (e.Type8 === '1') kinds.push('both')
  if (e.Type3 === '1') kinds.push('up')
  if (e.Type4 === '1') kinds.push('down')
  if (e.Type5 === '1') kinds.push('upMostly')
  if (e.Type6 === '1') kinds.push('downMostly')
  if (e.Type7 === '1') kinds.push('schedule')
  return kinds
}

function openDataKinds(code: number): EscalatorKind[] {
  if (code === 1) return ['both']
  if (code === 2 || code === 3) return ['oneway']
  if (code === 4) return ['schedule']
  return []
}

/**
 * Exits listed under 出口電梯 in the station's elevator text, e.g.
 * "1.出口電梯：出口1（…）、出口2（…） 2.月臺電梯：…" or "1.出口電梯：單一出口".
 * Elevators "between exit 3 and 4" are ambiguous and skipped, as are ones that don't reach the street.
 */
function exitsWithElevator(text: string, exitIds: string[]): string[] {
  const flat = stripTags(text).replace(/\n/g, ' ')
  const found = new Set<string>()
  for (const part of flat.split('出口電梯').slice(1)) {
    let section = part.split(/月臺電梯|轉乘電梯|停車場電梯/)[0]
    section = section
      // e.g. 龍山寺 "出口2（B1至龍山商場夾層）": an elevator inside the station, not from the street.
      .replace(/出口\s*[A-Z]?\d+[A-Z]?\s*[（(][^）)]*(B\d|夾層)[^）)]*[）)]/g, ' ')
      .replace(/[（(〈][^）)〉]*[）)〉]/g, ' ')
      .replace(/出口\s*[A-Z]?\d+[A-Z]?\s*[、及與和]\s*(出口)?\s*[A-Z]?\d+[A-Z]?\s*中間/g, ' ')
    if (section.includes('單一出口')) {
      if (exitIds.length === 1) found.add(exitIds[0])
      continue
    }
    const matches = [...section.matchAll(/出口\s*([A-Z]?\d+[A-Z]?(?:\s*[,，、]\s*[A-Z]?\d+[A-Z]?)*)/g)]
    if (matches.length === 0 && exitIds.length === 1 && section.replace(/[\s：:\d.]/g, '')) found.add(exitIds[0])
    for (const m of matches) {
      for (const id of m[1].split(/[,，、]/)) {
        const norm = normalizeExitId(id)
        if (exitIds.includes(norm)) found.add(norm)
      }
    }
  }
  return [...found]
}

/**
 * Lines about elevators inside the station (月臺電梯 / 轉乘電梯 …) from the station's elevator text,
 * dropping the 出口電梯 part, e.g.
 * "1.出口電梯：出口1（…）\n2.月臺電梯：大廳層付費區" -> ["月臺電梯：大廳層付費區"].
 * Texts without these headings (台北車站 lists numbered elevators) are kept whole.
 */
function insideElevatorLines(text: string): string[] {
  const lines = stripTags(text)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
  if (!lines.some((l) => /出口電梯|月臺電梯|轉乘電梯/.test(l))) return lines
  const out: string[] = []
  let inside = false
  let header: string | null = null
  for (const raw of lines) {
    let line = raw.replace(/^\d+[.．]\s*/, '')
    if (/^\S{1,8}線[：:]$/.test(line)) {
      header = line
      continue
    }
    if (line.includes('出口電梯') && /月臺電梯/.test(line)) line = line.slice(line.indexOf('月臺電梯'))
    if (/^出口電梯/.test(line)) {
      inside = false
      continue
    }
    if (/月臺電梯|轉乘電梯|停車場電梯/.test(line)) {
      inside = true
      if (header) out.push(header)
      header = null
    }
    if (inside) out.push(line.replace(/^\d+[.．]\s*/, ''))
  }
  return out
}

/** "動物園站" -> "動物園", but keep names where 站 is part of the name. */
const KEEP_STATION_SUFFIX = new Set(['台北車站', '高鐵桃園站'])
function tdxStationName(zh: string, en: string): { name: string; nameEn: string } {
  if (KEEP_STATION_SUFFIX.has(zh) || !zh.endsWith('站')) return { name: zh, nameEn: en }
  return { name: zh.slice(0, -1), nameEn: en.replace(/\s+Station$/, '') }
}

/** "頂埔出口3" -> "3", "動物園站出口" -> "0" (single exit), "機場連通道出口" -> "機場連通道". */
function tdxExitId(exitName: string, stationName: string): string {
  let s = exitName.trim()
  if (s.startsWith(stationName)) s = s.slice(stationName.length).replace(/^站/, '')
  if (s === '出口' || s === '') return '0'
  if (/^出口/.test(s)) return normalizeExitId(s)
  return s.replace(/出口$/, '')
}

function exitSortKey(id: string): [string, number] {
  const m = id.match(/^([A-Z]*)(\d+)/)
  return m ? [m[1], Number(m[2])] : [id, 0]
}

async function main() {
  console.log('1/5 Taipei Metro line list')
  const menuTw = await cached('metro/menuline-tw', () => metroApi<MenuLine[]>('menuline', { LineID: '0', Lang: 'tw' }))
  const menuEn = await cached('metro/menuline-en', () => metroApi<MenuLine[]>('menuline', { LineID: '0', Lang: 'en' }))

  const enName = new Map<string, string>()
  for (const line of menuEn) for (const s of line.LineStations) enName.set(s.SID, s.StationName)
  const enLineName = new Map(menuEn.map((l) => [l.LineField, l.LineName.replace(/^\S+\s+/, '')]))

  const lines: Line[] = []
  const stationCodes = new Map<string, Set<string>>()
  const stationLines = new Map<string, Set<LineId>>()
  const stationNames = new Map<string, { name: string; subName: string }>()

  for (const menuLine of menuTw) {
    const id = menuLine.LineField as LineId
    if (!(id in LINE_COLORS)) {
      console.warn(`  ! skipping unknown line ${menuLine.LineField}`)
      continue
    }
    lines.push({
      id,
      name: menuLine.LineName.replace(/^\S+\s+/, ''),
      nameEn: enLineName.get(id) ?? id,
      color: LINE_COLORS[id],
      stops: menuLine.LineStations.map((s) => ({ code: normalizeCode(s.StationLabel), sid: s.SID })),
    })
    for (const s of menuLine.LineStations) {
      if (!stationCodes.has(s.SID)) stationCodes.set(s.SID, new Set())
      if (!stationLines.has(s.SID)) stationLines.set(s.SID, new Set())
      stationCodes.get(s.SID)!.add(normalizeCode(s.StationLabel))
      stationLines.get(s.SID)!.add(id)
      if (!stationNames.has(s.SID)) stationNames.set(s.SID, { name: s.StationName, subName: s.StationSubName })
    }
  }

  console.log(`2/5 Station pages (${stationCodes.size} stations)`)
  const stations: Record<string, Station> = {}
  for (const [sid, codes] of stationCodes) {
    const detail = await cached(`metro/station-${sid}`, () =>
      metroApi<StationDetail>('stationdetail', { SID: sid, Lang: 'tw' }),
    )
    const info = detail.stationInfo
    const lat = toNumber(info.StationCoordinates?.Latitude)
    const lon = toNumber(info.StationCoordinates?.Longitude)
    if (lat === null || lon === null) throw new Error(`Station ${sid} ${info.Name} has no coordinates`)

    const elevatorText = info.Elevator ?? ''
    const exits: StationExit[] = detail.stationExitInfoList.map((e) => {
      const elat = toNumber(e.ExitCoordinates?.Latitude)
      const elon = toNumber(e.ExitCoordinates?.Longitude)
      return {
        id: normalizeExitId(e.ExitNO),
        lat: round(elat ?? lat),
        lon: round(elon ?? lon),
        approximatePosition: elat === null || elon === null,
        description: stripTags(e.Describe ?? ''),
        note: stripTags(e.Note ?? ''),
        accessible: e.Disabled === '1',
        stairs: e.Type2 === '1',
        elevator: e.Type1 === '1',
        escalators: escalatorKinds(e),
        openData: null,
      }
    })
    exits.sort((a, b) => {
      const [pa, na] = exitSortKey(a.id)
      const [pb, nb] = exitSortKey(b.id)
      return pa.localeCompare(pb) || na - nb
    })

    const names = stationNames.get(sid)!
    stations[sid] = {
      sid,
      source: 'website',
      operator: TRTC_OPERATOR,
      officialUrl: `https://web.metro.taipei/pages/tw/station/${sid}`,
      elevatorInfo: stripTags(elevatorText),
      insideElevators: insideElevatorLines(elevatorText).join('\n'),
      name: names.name,
      nameEn: enName.get(sid) ?? '',
      subName: names.subName,
      codes: [...codes].sort(),
      lines: [...stationLines.get(sid)!],
      lat: round(lat),
      lon: round(lon),
      exits,
    }
    process.stdout.write('.')
  }
  process.stdout.write('\n')

  console.log('3/5 Open data (data.taipei 臺北捷運車站出入口資料服務)')
  const openData = await loadOpenData()
  const sidByCode = new Map<string, string>()
  for (const [sid, codes] of stationCodes) for (const c of codes) sidByCode.set(c, sid)

  // Station codes in the open data are not always right (新北投 is tagged R27, 小碧潭 G01A),
  // so match by station name first and fall back to the code.
  const sidByName = new Map<string, string>()
  for (const s of Object.values(stations)) {
    sidByName.set(s.name, s.sid)
    sidByName.set(`${s.name}站`, s.sid)
  }

  const unmatchedOpenData: string[] = []
  for (const row of openData) {
    const sid = sidByName.get(row.stationName) ?? row.codes.map((c) => sidByCode.get(c)).find(Boolean)
    const station = sid ? stations[sid] : undefined
    let exit = station?.exits.find((e) => e.id === row.exitId)
    // Single-exit stations are numbered "0" in open data.
    if (!exit && station?.exits.length === 1 && row.exitId === '0') exit = station.exits[0]
    if (!exit) {
      unmatchedOpenData.push(`${row.stationName}(${row.codes.join('/')}) exit ${row.exitId}`)
      continue
    }
    // The open data's Elevator flag is not used for these stations: at stations whose hall is at
    // street level (most of 淡水線) it marks the platform elevator, not an elevator at the exit.
    exit.openData = row.data
  }

  // 環狀線 is run by 新北捷運 and missing from data.taipei; its exits are in NTMC's TDX data.
  const ntmcRows = (await tdx<TdxExit[]>('StationExit', 'NTMC')).filter((r) => r.StationID.startsWith('Y'))
  for (const r of ntmcRows) {
    const sid = sidByCode.get(normalizeCode(r.StationID))
    const station = sid ? stations[sid] : undefined
    const id = tdxExitId(r.ExitName.Zh_tw, r.StationName.Zh_tw)
    let exit = station?.exits.find((e) => e.id === id)
    if (!exit && station?.exits.length === 1 && id === '0') exit = station.exits[0]
    if (!exit) {
      unmatchedOpenData.push(`${r.StationName.Zh_tw}(${r.StationID}) ${r.ExitName.Zh_tw}`)
      continue
    }
    if (exit.openData) continue
    exit.openData = {
      provider: '新北捷運（TDX）',
      escalator: r.Escalator as OpenDataEscalatorCode,
      stair: r.Stair,
      elevator: r.Elevator,
      updated: r.UpdateTime.slice(0, 10),
    }
  }

  // Any source saying there is an escalator / elevator counts.
  const fromStationText: string[] = []
  const fromOpenData: string[] = []
  for (const station of Object.values(stations)) {
    const listed = exitsWithElevator(
      station.elevatorInfo,
      station.exits.map((e) => e.id),
    )
    for (const exit of station.exits) {
      if (!exit.elevator && listed.includes(exit.id)) {
        exit.elevator = true
        exit.elevatorSource = 'stationText'
        fromStationText.push(`${station.name} ${exit.id} 電梯`)
      }
      const od = exit.openData
      if (!od) continue
      if (!exit.elevator && od.elevator) {
        exit.elevator = true
        exit.elevatorSource = 'openData'
        fromOpenData.push(`${station.name} ${exit.id} 電梯`)
      }
      if (exit.escalators.length === 0 && od.escalator !== 0) {
        exit.escalators = openDataKinds(od.escalator)
        exit.escalatorSource = 'openData'
        fromOpenData.push(`${station.name} ${exit.id} 電扶梯`)
      }
    }
  }

  console.log('4/5 Other operators (TDX open data) and light rail')
  for (const def of TDX_LINES) {
    const rows = (await tdx<TdxExit[]>('StationExit', def.tdxOperator)).filter((r) =>
      r.StationID.startsWith(def.codePrefix),
    )
    const byStation = new Map<string, TdxExit[]>()
    for (const r of rows) {
      if (!byStation.has(r.StationID)) byStation.set(r.StationID, [])
      byStation.get(r.StationID)!.push(r)
    }
    const codes = [...byStation.keys()].sort((a, b) => {
      const [pa, na] = exitSortKey(a)
      const [pb, nb] = exitSortKey(b)
      return pa.localeCompare(pb) || na - nb || a.localeCompare(b)
    })
    lines.push({
      id: def.id,
      name: def.name,
      nameEn: def.nameEn,
      color: LINE_COLORS[def.id],
      stops: codes.map((code) => ({ code, sid: code })),
    })
    for (const code of codes) {
      const stationRows = byStation.get(code)!
      const { name, nameEn } = tdxStationName(stationRows[0].StationName.Zh_tw, stationRows[0].StationName.En)
      const exits: StationExit[] = stationRows.map((r) => ({
        id: tdxExitId(r.ExitName.Zh_tw, stationRows[0].StationName.Zh_tw),
        lat: round(r.ExitPosition.PositionLat),
        lon: round(r.ExitPosition.PositionLon),
        approximatePosition: false,
        description: r.LocationDescription ?? '',
        note: '',
        accessible: r.Elevator,
        stairs: r.Stair,
        elevator: r.Elevator,
        escalators: openDataKinds(r.Escalator),
        openData: {
          provider: `${def.operator}（TDX）`,
          escalator: r.Escalator as OpenDataEscalatorCode,
          stair: r.Stair,
          elevator: r.Elevator,
          updated: r.UpdateTime.slice(0, 10),
        },
      }))
      // Numbered exits first (1, 1A, 2…), then named ones (連通道).
      exits.sort((a, b) => {
        const [pa, na] = exitSortKey(a.id)
        const [pb, nb] = exitSortKey(b.id)
        const named = (id: string) => (/^[A-Z]?\d/.test(id) ? 0 : 1)
        return named(a.id) - named(b.id) || na - nb || pa.localeCompare(pb) || a.id.localeCompare(b.id)
      })
      const lat = exits.reduce((sum, e) => sum + e.lat, 0) / exits.length
      const lon = exits.reduce((sum, e) => sum + e.lon, 0) / exits.length
      stations[code] = {
        sid: code,
        source: 'openData',
        operator: def.operator,
        officialUrl: def.officialUrl,
        elevatorInfo: '',
        insideElevators: '',
        name,
        nameEn,
        subName: '',
        codes: [code],
        lines: [def.id],
        lat: round(lat),
        lon: round(lon),
        exits,
      }
    }
  }
  for (const def of LIGHT_RAIL) {
    lines.push({
      id: def.id,
      name: def.name,
      nameEn: def.nameEn,
      color: LINE_COLORS[def.id],
      stops: def.stops.map(([code]) => ({ code, sid: code })),
    })
    for (const [code, name, nameEn] of def.stops) {
      stations[code] = {
        sid: code,
        source: 'none',
        operator: def.operator,
        officialUrl: def.officialUrl,
        elevatorInfo: '',
        insideElevators: '',
        name,
        nameEn,
        subName: '',
        codes: [code],
        lines: [def.id],
        lat: 0,
        lon: 0,
        exits: [],
      }
    }
  }

  console.log('5/5 Writing', path.relative(ROOT, OUT_FILE))
  const network: NetworkData = { generatedAt: new Date().toISOString(), lines, stations }
  await mkdir(path.dirname(OUT_FILE), { recursive: true })
  await writeFile(OUT_FILE, JSON.stringify(network))

  // Summary -----------------------------------------------------------------
  const allExits = Object.values(stations).flatMap((s) => s.exits.map((e) => ({ s, e })))
  const kindCount = new Map<string, number>()
  for (const { e } of allExits) {
    const key = e.escalators.length ? e.escalators.join('+') : 'none'
    kindCount.set(key, (kindCount.get(key) ?? 0) + 1)
  }
  const noExitStations = Object.values(stations).filter((s) => s.exits.length === 0 && s.source !== 'none')
  const noOpenData = allExits.filter(({ e }) => !e.openData)
  const approx = allExits.filter(({ e }) => e.approximatePosition)

  console.log(`\nStations: ${Object.keys(stations).length}, exits: ${allExits.length}`)
  console.log('Escalator kinds:', Object.fromEntries([...kindCount].sort((a, b) => b[1] - a[1])))
  if (noExitStations.length)
    console.log('Stations without exit info:', noExitStations.map((s) => `${s.codes.join('/')} ${s.name}`).join(', '))
  if (approx.length)
    console.log('Exits without coordinates:', approx.map(({ s, e }) => `${s.name} ${e.id}`).join(', '))
  if (unmatchedOpenData.length) console.log('Open data rows not matched:', unmatchedOpenData.join(', '))
  if (noOpenData.length)
    console.log('Exits without open data row:', noOpenData.map(({ s, e }) => `${s.name} ${e.id}`).join(', '))
  if (fromStationText.length) console.log('Added from the station 出口電梯 text:', fromStationText.join(', '))
  if (fromOpenData.length) console.log('Added from the open data:', fromOpenData.join(', '))
  const differs = allExits.filter(
    ({ s, e }) => s.source === 'website' && e.openData && (e.openData.escalator !== 0) !== (e.escalators.length > 0),
  )
  if (differs.length)
    console.log(
      'Website lists an escalator the open data does not:',
      differs.map(({ s, e }) => `${s.name} ${e.id} [${e.escalators.join('+') || 'none'} vs ${e.openData!.escalator}]`).join(', '),
    )
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
