import { useEffect, useRef } from 'react'
import { LINE_BY_ID, TAIPEI_MAIN_SID, orderedCodes, textOn } from '../data/network'
import {
  ESCALATOR_LABEL,
  OPEN_DATA_ESCALATOR,
  exitLabel,
  exitShortLabel,
  exitSymbol,
  formatNote,
  matchesFilter,
  type ExitFilter,
} from '../lib/escalator'
import type { Station, StationExit } from '../types'
import ExitCompass from './ExitCompass'
import { Icon, SymbolIcon } from './Icon'

interface StationDetailProps {
  station: Station
  selectedExitId: string | null
  filter: ExitFilter
  backLabel: string
  onBack: () => void
  onSelectExit: (exitId: string) => void
}

/**
 * The website lists only platform elevators (月臺電梯) and no exit elevators: the station hall is at
 * street level, which is why none of the exits has an escalator either.
 */
function hallAtStreetLevel(station: Station): boolean {
  return (
    station.source === 'website' &&
    station.exits.length > 0 &&
    station.exits.every((e) => e.escalators.length === 0) &&
    station.elevatorInfo.includes('月臺電梯') &&
    !station.elevatorInfo.includes('出口電梯')
  )
}

export default function StationDetail({
  station,
  selectedExitId,
  filter,
  backLabel,
  onBack,
  onSelectExit,
}: StationDetailProps) {
  const cardRefs = useRef(new Map<string, HTMLElement>())

  useEffect(() => {
    if (!selectedExitId) return
    cardRefs.current.get(selectedExitId)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedExitId, station.sid])

  const codes = orderedCodes(station)
  const withEscalator = station.exits.filter((e) => e.escalators.length > 0).length
  const withElevator = station.exits.filter((e) => e.elevator).length
  const matching = station.exits.filter((e) => matchesFilter(e, filter)).length
  const insideLines = station.insideElevators.split('\n').filter(Boolean)
  // 台北車站 lists numbered elevators without saying which are exit or platform elevators.
  const insideTitle = station.elevatorInfo.includes('月臺電梯') ? '進站後（大廳到月臺）' : '官網電梯說明'
  const lineNames = station.lines.map((id) => LINE_BY_ID[id]?.name).filter(Boolean)

  return (
    <section className="station">
      <button type="button" className="back-button" onClick={onBack}>
        <Icon icon="back" size={16} strokeWidth={2.4} />
        {backLabel}
      </button>

      <header className="station__header">
        <div className="station__codes">
          {codes.map(({ code, line }) => (
            <span
              key={code}
              className="code-chip code-chip--lg"
              style={{ background: line.color, color: textOn(line.color) }}
              title={line.name}
            >
              {code}
            </span>
          ))}
        </div>
        <h2 className="station__name">
          {station.name}
          {station.subName && <small>（{station.subName}）</small>}
        </h2>
        <p className="station__en">{station.nameEn}</p>
        {station.exits.length > 0 && (
          <p className="station__stats">
            {station.exits.length} 個出口 · {withEscalator} 個有電扶梯 · {withElevator} 個有電梯
            {filter !== 'all' && (
              <>
                {' '}
                · 符合篩選 <strong>{matching}</strong> 個
              </>
            )}
          </p>
        )}
        {station.officialUrl && (
          <a className="text-link" href={station.officialUrl} target="_blank" rel="noreferrer">
            {station.source === 'website' ? '臺北捷運官網車站資訊' : `${station.operator}官網`}
            <Icon icon="external" size={13} />
          </a>
        )}
      </header>

      {station.sid === TAIPEI_MAIN_SID && (
        <p className="callout">
          台北車站的捷運出口為 <strong>M1–M8</strong>。周邊另有 Y、Z、R、K
          等字母開頭的地下街出口，並非臺北捷運的出入口，未收錄於官方資料。
        </p>
      )}

      {station.source === 'none' ? (
        <p className="callout callout--muted">
          {lineNames.join('、')}目前沒有公開的出口資料（電扶梯、電梯），所以路線圖上以半透明顯示。
        </p>
      ) : station.exits.length === 0 ? (
        <p className="empty">此站目前沒有出入口資料。</p>
      ) : (
        <>
          {hallAtStreetLevel(station) && (
            <p className="callout callout--muted">
              這站的出口都沒有電扶梯。官網只列出月臺電梯、沒有出口電梯，大廳應和地面同層，從出口走進大廳不用上下樓；開放資料標示的電梯可能是大廳到月臺的電梯。
            </p>
          )}
          {station.source === 'openData' && (
            <p className="callout callout--muted">
              本站資料來自{station.operator}的開放資料（TDX），只標示電扶梯「雙向／單向」，沒有逐座標示向上或向下，也沒有區分出口或大廳到月臺的設施。
            </p>
          )}

          <h3 className="station__section">出口（地面到大廳）</h3>
          <ExitCompass
            station={station}
            selectedExitId={selectedExitId}
            filter={filter}
            onSelectExit={onSelectExit}
          />

          <ul className="exit-list">
            {station.exits.map((exit) => (
              <ExitCard
                key={exit.id}
                exit={exit}
                sourceIsWebsite={station.source === 'website'}
                selected={exit.id === selectedExitId}
                dimmed={!matchesFilter(exit, filter)}
                onSelect={() => onSelectExit(exit.id)}
                cardRef={(el) => {
                  if (el) cardRefs.current.set(exit.id, el)
                  else cardRefs.current.delete(exit.id)
                }}
              />
            ))}
          </ul>

          {insideLines.length > 0 && (
            <section className="inside-info">
              <h3 className="station__section">{insideTitle}</h3>
              <p className="inside-info__source">
                <Icon icon="elevator" size={15} strokeWidth={2} />
                電梯位置（臺北捷運官網）
              </p>
              <ul>
                {insideLines.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      <p className="station__scope">
        出口的電扶梯與電梯：臺北捷運官網的出口標示、官網電梯說明、開放資料，任一個標示有就列出，並註明不是來自官網出口標示的項目。開放資料沒有區分出口或大廳到月臺的設施，這類項目可能是進站後的設施。
      </p>
    </section>
  )
}

interface ExitCardProps {
  exit: StationExit
  /** Exit facilities come from the website and the open data is a separate reference. */
  sourceIsWebsite: boolean
  selected: boolean
  dimmed: boolean
  onSelect: () => void
  cardRef: (el: HTMLElement | null) => void
}

function ExitCard({ exit, sourceIsWebsite, selected, dimmed, onSelect, cardRef }: ExitCardProps) {
  const symbol = exitSymbol(exit)
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${exit.lat},${exit.lon}`

  return (
    <li
      ref={cardRef}
      className={`exit-card${selected ? ' is-selected' : ''}${dimmed ? ' is-dimmed' : ''}`}
      aria-current={selected || undefined}
    >
      <button type="button" className="exit-card__main" onClick={onSelect}>
        <span className={`exit-badge exit-badge--${symbol}`}>
          <SymbolIcon symbol={symbol} size={14} strokeWidth={symbol === 'elevator' ? 2.2 : 3} />
          <span>{exitShortLabel(exit.id)}</span>
        </span>
        <span className="exit-card__body">
          <span className="exit-card__title">
            {exitLabel(exit.id)}
            {exit.accessible && (
              <span className="tag tag--accessible" title="無障礙出口">
                <Icon icon="accessible" size={13} strokeWidth={2.2} />
                無障礙
              </span>
            )}
          </span>
          <span className="escalators">
            {exit.escalators.map((k) => (
              <span key={k} className={`esc esc--${k}`}>
                <SymbolIcon symbol={k} size={14} strokeWidth={2.8} />
                {ESCALATOR_LABEL[k]}
                {exit.escalatorSource && <small className="esc__source">開放資料</small>}
              </span>
            ))}
            {exit.elevator && (
              <span className="esc esc--elevator">
                <SymbolIcon symbol="elevator" size={14} strokeWidth={2.2} />
                電梯
                {exit.elevatorSource && (
                  <small className="esc__source">{exit.elevatorSource === 'openData' ? '開放資料' : '官網電梯說明'}</small>
                )}
              </span>
            )}
            {exit.escalators.length === 0 && (
              <span className="esc esc--none">
                {!exit.elevator && <SymbolIcon symbol="none" size={14} strokeWidth={3} />}
                無電扶梯
              </span>
            )}
          </span>
          <span className="facilities">
            <span className={`facility${exit.stairs ? '' : ' is-off'}`}>
              <Icon icon="stairs" size={14} strokeWidth={2.2} />
              {exit.stairs ? '樓梯' : '無樓梯'}
            </span>
            {!exit.elevator && (
              <span className="facility is-off">
                <Icon icon="elevator" size={14} strokeWidth={2} />
                無電梯
              </span>
            )}
          </span>
          {exit.description && <span className="exit-card__desc">{exit.description}</span>}
        </span>
      </button>

      {exit.note && (
        <div className="exit-card__note">
          <strong>官網備註</strong>
          <span>{formatNote(exit.note)}</span>
        </div>
      )}

      <div className="exit-card__meta">
        {exit.openData && sourceIsWebsite ? (
          <span className="opendata">
            開放資料・{exit.openData.provider}：{OPEN_DATA_ESCALATOR[exit.openData.escalator]}、
            {exit.openData.elevator ? '有電梯' : '無電梯'}
          </span>
        ) : sourceIsWebsite ? (
          <span className="opendata is-missing">開放資料無此出口</span>
        ) : null}
        {exit.approximatePosition && <span className="opendata is-missing">位置為車站概略位置</span>}
        <a className="text-link" href={gmaps} target="_blank" rel="noreferrer">
          Google 地圖
          <Icon icon="external" size={13} />
        </a>
      </div>
    </li>
  )
}
