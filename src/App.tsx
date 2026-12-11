import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent } from 'react'
import AboutDialog from './components/AboutDialog'
import { Icon, SymbolIcon } from './components/Icon'
import LineDiagram from './components/LineDiagram'
import RouteMap, { type FocusRequest, type FocusTarget } from './components/RouteMap'
import SearchBox from './components/SearchBox'
import StationDetail from './components/StationDetail'
import { LINE_BY_ID, LINES_WITH_DATA, STATION_LIST, STATIONS, TAIPEI_MAIN_SID, hasExitData } from './data/network'
import { FILTER_LABEL, type ExitFilter, type ExitSymbol } from './lib/escalator'
import type { LineId } from './types'

interface UrlState {
  sid: string | null
  exitId: string | null
  lineId: LineId | null
}

function readUrl(): UrlState {
  const params = new URLSearchParams(window.location.search)
  const sid = params.get('station')
  const station = sid ? STATIONS[sid] : undefined
  const exitId = params.get('exit')
  const line = params.get('line') as LineId | null
  return {
    sid: station ? station.sid : null,
    exitId: station && exitId && station.exits.some((e) => e.id === exitId) ? exitId : null,
    lineId: line && line in LINE_BY_ID ? line : null,
  }
}

function writeUrl({ sid, exitId, lineId }: UrlState) {
  const params = new URLSearchParams()
  if (lineId) params.set('line', lineId)
  if (sid) params.set('station', sid)
  if (sid && exitId) params.set('exit', exitId)
  const query = params.toString()
  const url = `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`
  if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(null, '', url)
  }
}

const FILTERS: ExitFilter[] = ['all', 'up', 'down', 'elevator', 'none']
const FILTER_SYMBOL: Record<ExitFilter, ExitSymbol | null> = {
  all: null,
  up: 'up',
  down: 'down',
  elevator: 'elevator',
  none: 'none',
}

function distanceMeters(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const rad = Math.PI / 180
  const x = (bLon - aLon) * rad * Math.cos(((aLat + bLat) / 2) * rad)
  const y = (bLat - aLat) * rad
  return Math.sqrt(x * x + y * y) * 6_371_000
}

// ---------------------------------------------------------------------------
// Mobile: the map sits above a panel whose top edge can be dragged to resize the map.

const MOBILE_QUERY = '(max-width: 820px)'
/** Map heights the sheet snaps to, as a share of the viewport height. */
const SNAPS = { small: 0.3, medium: 0.46, large: 0.72 } as const
type Snap = keyof typeof SNAPS

const isMobile = () => window.matchMedia(MOBILE_QUERY).matches

export default function App() {
  const [initial] = useState(readUrl)
  const [selectedSid, setSelectedSid] = useState<string | null>(initial.sid)
  const [selectedExitId, setSelectedExitId] = useState<string | null>(initial.exitId)
  const [lineId, setLineId] = useState<LineId>(
    initial.lineId ?? (initial.sid ? STATIONS[initial.sid].lines[0] : 'R'),
  )
  const [filter, setFilter] = useState<ExitFilter>('all')
  const [focus, setFocus] = useState<FocusRequest>(() => {
    if (initial.sid) return { kind: 'station', sid: initial.sid, nonce: 0 }
    if (initial.lineId) return { kind: 'line', lineId: initial.lineId, nonce: 0 }
    return { kind: 'core', nonce: 0 }
  })
  const [aboutOpen, setAboutOpen] = useState(false)
  const [locating, setLocating] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  /** Map height on mobile: a snap point, or a pixel value while dragging. */
  const [mapHeight, setMapHeight] = useState<Snap | number>(initial.sid ? 'small' : 'medium')
  const panelRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ startY: number; startH: number; moved: boolean } | null>(null)

  useEffect(() => {
    writeUrl({ sid: selectedSid, exitId: selectedExitId, lineId: selectedSid ? null : lineId })
  }, [selectedSid, selectedExitId, lineId])

  useEffect(() => {
    if (!message) return
    const t = window.setTimeout(() => setMessage(null), 4000)
    return () => window.clearTimeout(t)
  }, [message])

  const requestFocus = useCallback((target: FocusTarget) => {
    setFocus({ ...target, nonce: Date.now() })
  }, [])

  /** Brings the panel content (station or line list) to the top of the panel. */
  const showPanelBody = useCallback(() => {
    const panel = panelRef.current
    const body = bodyRef.current
    if (!panel || !body) return
    requestAnimationFrame(() => {
      const sticky = panel.querySelector<HTMLElement>('.filters-bar')
      const top = body.offsetTop - (sticky?.offsetHeight ?? 0) - (isMobile() ? 18 : 0)
      if (panel.scrollTop > top || isMobile()) panel.scrollTo({ top: Math.max(0, top) })
    })
  }, [])

  // Opened from a shared link to a station: show the station rather than the panel header.
  useEffect(() => {
    if (initial.sid) showPanelBody()
  }, [initial.sid, showPanelBody])

  const selectStation = useCallback(
    (sid: string) => {
      const station = STATIONS[sid]
      if (!station) return
      setSelectedSid(sid)
      setSelectedExitId(null)
      setLineId((current) => (station.lines.includes(current) ? current : station.lines[0]))
      requestFocus({ kind: 'station', sid })
      if (isMobile()) setMapHeight('small')
      showPanelBody()
    },
    [requestFocus, showPanelBody],
  )

  const selectLine = (id: LineId) => {
    setLineId(id)
    setSelectedSid(null)
    setSelectedExitId(null)
    requestFocus({ kind: 'line', lineId: id })
    if (isMobile()) setMapHeight('medium')
  }

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setMessage('這個瀏覽器不支援定位')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false)
        const { latitude: lat, longitude: lon } = pos.coords
        let nearest = null
        let best = Infinity
        for (const s of STATION_LIST) {
          if (!hasExitData(s)) continue
          const d = distanceMeters(lat, lon, s.lat, s.lon)
          if (d < best) {
            best = d
            nearest = s
          }
        }
        if (!nearest || best > 3000) {
          setMessage('附近 3 公里內沒有捷運站')
          return
        }
        selectStation(nearest.sid)
        setMessage(`離你最近的車站：${nearest.name}（約 ${Math.round(best)} 公尺）`)
      },
      (err) => {
        setLocating(false)
        setMessage(err.code === err.PERMISSION_DENIED ? '無法取得位置：未允許定位權限' : '無法取得目前位置')
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  }

  // Sheet handle: drag to resize the map, tap to switch between a small and a medium map.
  const currentMapPx = () =>
    typeof mapHeight === 'number' ? mapHeight : SNAPS[mapHeight] * window.innerHeight
  const onHandleDown = (e: PointerEvent<HTMLButtonElement>) => {
    drag.current = { startY: e.clientY, startH: currentMapPx(), moved: false }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onHandleMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d) return
    const dy = e.clientY - d.startY
    if (!d.moved && Math.abs(dy) < 6) return
    d.moved = true
    const vh = window.innerHeight
    setMapHeight(Math.min(vh * 0.8, Math.max(vh * 0.16, d.startH + dy)))
  }
  const onHandleUp = () => {
    const d = drag.current
    if (!d?.moved) return
    const share = currentMapPx() / window.innerHeight
    const nearest = (Object.keys(SNAPS) as Snap[]).reduce((a, b) =>
      Math.abs(SNAPS[a] - share) <= Math.abs(SNAPS[b] - share) ? a : b,
    )
    setMapHeight(nearest)
  }
  const onHandleClick = () => {
    if (drag.current?.moved) {
      drag.current = null
      return
    }
    drag.current = null
    setMapHeight(currentMapPx() / window.innerHeight < 0.4 ? 'medium' : 'small')
  }

  const station = selectedSid ? STATIONS[selectedSid] : null
  const mapHeightCss = typeof mapHeight === 'number' ? `${mapHeight}px` : `${SNAPS[mapHeight] * 100}dvh`

  return (
    <div className="app" style={{ '--map-h': mapHeightCss } as CSSProperties}>
      <aside className="panel" aria-label="車站與出口列表" ref={panelRef}>
        <button
          type="button"
          className="sheet-handle"
          aria-label="調整地圖高度"
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          onClick={onHandleClick}
        >
          <span aria-hidden="true" />
        </button>

        <header className="panel__header">
          <div className="brand">
            <span className="brand__mark" aria-hidden="true">
              <SymbolIcon symbol="both" size={20} strokeWidth={2.6} />
            </span>
            <div>
              <h1>台北捷運手扶梯地圖</h1>
              <p>Taipei MRT Escalator Map · 出口電扶梯與電梯</p>
            </div>
          </div>
          <button type="button" className="icon-button" onClick={() => setAboutOpen(true)} aria-label="關於與資料來源">
            <Icon icon="info" size={20} strokeWidth={2} />
          </button>
        </header>

        <div className="panel__search">
          <SearchBox onSelectStation={selectStation} />
        </div>

        <nav className="line-tabs" aria-label="路線">
          {LINES_WITH_DATA.map((line) => (
            <button
              key={line.id}
              type="button"
              className={`line-tab${!station && lineId === line.id ? ' is-active' : ''}`}
              style={{ '--line-color': line.color } as CSSProperties}
              onClick={() => selectLine(line.id)}
              title={`${line.name} ${line.nameEn}`}
            >
              <span className="line-tab__swatch" />
              {line.name}
            </button>
          ))}
          <button
            type="button"
            className={`line-tab line-tab--feature${selectedSid === TAIPEI_MAIN_SID ? ' is-active' : ''}`}
            onClick={() => selectStation(TAIPEI_MAIN_SID)}
          >
            台北車站 M1–M8
          </button>
        </nav>

        <div className="filters-bar">
          <div className="filters" role="radiogroup" aria-label="依電扶梯方向或電梯篩選出口">
            {FILTERS.map((f) => {
              const sym = FILTER_SYMBOL[f]
              return (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={filter === f}
                  className={`filter${filter === f ? ' is-active' : ''}`}
                  onClick={() => setFilter(f)}
                >
                  {sym && <SymbolIcon symbol={sym} size={13} strokeWidth={sym === 'elevator' ? 2.2 : 3} />}
                  {FILTER_LABEL[f]}
                </button>
              )
            })}
          </div>
        </div>

        <div className="panel__body" ref={bodyRef}>
          {station ? (
            <StationDetail
              station={station}
              selectedExitId={selectedExitId}
              filter={filter}
              backLabel={LINE_BY_ID[lineId].name}
              onBack={() => {
                setSelectedSid(null)
                setSelectedExitId(null)
              }}
              onSelectExit={(exitId) => setSelectedExitId(exitId)}
            />
          ) : (
            <LineDiagram lineId={lineId} selectedSid={selectedSid} filter={filter} onSelectStation={selectStation} />
          )}
        </div>

        <footer className="panel__footer">
          資料：臺北捷運、新北捷運、桃園捷運開放資料 ·{' '}
          <button type="button" className="link-button" onClick={() => setAboutOpen(true)}>
            資料來源與說明
          </button>
        </footer>
      </aside>

      <main className="map-area">
        <RouteMap
          selectedSid={selectedSid}
          filter={filter}
          focus={focus}
          locating={locating}
          onSelectStation={selectStation}
          onLocate={locate}
        />
        {message && (
          <div className="toast" role="status">
            {message}
          </div>
        )}
      </main>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </div>
  )
}
