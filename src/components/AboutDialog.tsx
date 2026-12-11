import { useEffect, useRef } from 'react'
import { DATA_DATE } from '../data/network'
import { ESCALATOR_LABEL, OPEN_DATA_LABEL, type ExitSymbol } from '../lib/escalator'
import type { EscalatorKind, OpenDataEscalatorCode } from '../types'
import { Icon, SymbolIcon } from './Icon'

interface AboutDialogProps {
  open: boolean
  onClose: () => void
}

const KINDS: EscalatorKind[] = ['both', 'up', 'down', 'upMostly', 'downMostly', 'schedule', 'oneway']
const CODES: OpenDataEscalatorCode[] = [0, 1, 2, 3, 4]

export default function AboutDialog({ open, onClose }: AboutDialogProps) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className="about"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      aria-labelledby="about-title"
    >
      <div className="about__inner">
        <header className="about__header">
          <h2 id="about-title">關於這份地圖</h2>
          <button type="button" className="icon-button" onClick={onClose} aria-label="關閉">
            <Icon icon="close" size={18} strokeWidth={2.4} />
          </button>
        </header>

        <p>
          這是一份非官方的台北捷運出入口電扶梯地圖，整理每個車站每個出入口是否有電扶梯、電扶梯的運行方向，以及電梯、樓梯等設施。
          資料更新於 {DATA_DATE.toLocaleDateString('zh-TW')}。
        </p>
        <p className="about__small">
          出口的電扶梯與電梯：臺北捷運官網的出口標示、官網車站頁的「出口電梯」說明、開放資料，<strong>任一個標示有就算有</strong>，
          不是來自官網出口標示的項目會在出口卡片上註明來源。開放資料沒有區分出口或大廳到月臺的設施，這類項目可能是進站後的設施。
          官網列出的月臺電梯另外列在車站頁的「進站後（大廳到月臺）」。
        </p>

        <h3>電扶梯方向（臺北捷運官網「出入口型式」）</h3>
        <ul className="about__legend">
          {KINDS.map((k) => (
            <li key={k}>
              <span className={`exit-badge exit-badge--${k as ExitSymbol}`}>
                <SymbolIcon symbol={k} size={14} strokeWidth={3} />
              </span>
              {ESCALATOR_LABEL[k]}
            </li>
          ))}
          <li>
            <span className="exit-badge exit-badge--elevator">
              <SymbolIcon symbol="elevator" size={14} strokeWidth={2.2} />
            </span>
            沒有電扶梯，但有電梯
          </li>
          <li>
            <span className="exit-badge exit-badge--none">
              <SymbolIcon symbol="none" size={14} strokeWidth={3} />
            </span>
            沒有電扶梯也沒有電梯
          </li>
        </ul>
        <p className="about__small">
          出口方位圖上，電扶梯出口右上角的紫點表示這個出口另外有電梯。
          路線圖上半透明的路線與車站（淡海輕軌、安坑輕軌）目前沒有公開的出口資料。
        </p>
        <p className="about__small">
          「向上／向下」是電扶梯的實際運行方向。地下車站出站多為向上，高架車站（如文湖線多數車站）進站才是向上。
        </p>

        <h3>政府開放資料的 Escalator 欄位</h3>
        <p className="about__small">
          開放資料（data.taipei「臺北捷運車站出入口資料服務」，環狀線為新北捷運的 TDX 資料）以出站／入站描述方向，代碼如下。每張出口卡片下方都會附上開放資料的原始標示。
        </p>
        <ul className="about__codes">
          {CODES.map((c) => (
            <li key={c}>
              <code>{c}</code> {OPEN_DATA_LABEL[c]}
            </li>
          ))}
        </ul>

        <h3>資料來源</h3>
        <ul className="about__sources">
          <li>
            <a href="https://www.metro.taipei/" target="_blank" rel="noreferrer">
              臺北捷運公司官網
            </a>
            ：各車站「出口資訊」（出入口型式、位置描述、座標、備註），依其
            <a
              href="https://www.metro.taipei/News_Content.aspx?n=BD13B1ACE1C92D02&sms=397D9220FC82B394&s=791780E919AB130C"
              target="_blank"
              rel="noreferrer"
            >
              政府網站資料開放宣告
            </a>
            使用
          </li>
          <li>
            <a href="https://data.gov.tw/dataset/131731" target="_blank" rel="noreferrer">
              臺北捷運車站出入口資料服務
            </a>
            （data.taipei／政府資料開放平臺，政府資料開放授權條款－第 1 版）
          </li>
          <li>
            <a href="https://tdx.transportdata.tw/" target="_blank" rel="noreferrer">
              TDX 運輸資料流通服務
            </a>
            ：三鶯線（新北捷運）、機場捷運（桃園捷運）、貓空纜車的出入口資料（政府資料開放授權條款－第 1 版）。這些路線只標示電扶梯「雙向／單向」，沒有逐座標示向上或向下
          </li>
          <li>
            路線圖：本站依官方站序與轉乘關係自行繪製的示意圖，未使用官方路線圖圖檔；路線顏色僅供辨識，非官方配色
          </li>
        </ul>

        <p className="about__warning">
          <Icon icon="warning" size={15} strokeWidth={2.2} />
          電扶梯可能因維修、施工或節能時段暫停或調整方向，請以現場公告為準。本站與臺北捷運公司無關。
        </p>
      </div>
    </dialog>
  )
}
