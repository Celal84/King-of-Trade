import { useEffect, useRef, useState } from 'react'
import { CalendarSearch, Camera, ChartSpline, ChevronsRight, FoldVertical, Maximize, MoveVertical, Percent, RotateCcw, SlidersHorizontal, StickyNote, UnfoldVertical, ZoomIn, ZoomOut, type LucideIcon } from 'lucide-react'
import Menu, { MenuRow, MenuTitle } from './Menu'
import { displayName } from '../data/symbols'
import { usePick } from '../store/app'
import { paneApis } from '../lib/chartRegistry'
import type { Timeframe } from '../types'

const DAY = 86_400_000
const ytd = () => Date.now() - new Date(new Date().getFullYear(), 0, 1).getTime()
const RANGES: [string, Timeframe, () => number][] = [
  ['1G', '5m', () => DAY], ['5G', '15m', () => 5 * DAY], ['1A', '1h', () => 31 * DAY], ['3A', '1d', () => 92 * DAY], ['6A', '1d', () => 183 * DAY],
  ['YBB', '1d', ytd], ['1Y', '1d', () => 366 * DAY], ['5Y', '1w', () => 5 * 366 * DAY], ['Tümü', '1M', () => 100 * 366 * DAY],
]

function Clock() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])
  return <span className="text-[11px] text-mute tabular-nums whitespace-nowrap px-1" title="Türkiye saati">{now.toLocaleTimeString('tr-TR', { timeZone: 'Europe/Istanbul' })} (UTC+3)</span>
}

/** Alt çubuk: hazır aralıklar ve ölçek; seyrek kullanılan grafik işlemleri ⋯ menüsündedir. */
export default function BottomBar({ mobile }: { mobile: boolean }) {
  const { active, logScale, percentScale, panes, notes, setNote, set } = usePick('active', 'logScale', 'percentScale', 'panes', 'notes', 'setNote', 'set')
  const dateRef = useRef<HTMLInputElement>(null)
  const editNote = () => {
    const text = window.prompt(`${displayName(panes[active])} için not (boş bırakırsanız silinir):`, notes[panes[active]] ?? '')
    if (text !== null) setNote(panes[active], text.trim())
  }
  const api = () => paneApis.get(active)
  return (
    <footer className="flex items-center h-10 px-1 bg-panel border-t border-line shrink-0">
      <div className="flex items-center flex-1 min-w-0 overflow-x-auto no-scrollbar">
        {RANGES.map(([label, tf, ms]) => (
          <button key={label} className={`btn px-2 text-mute hover:text-txt ${mobile ? 'flex-1 justify-center' : ''}`} onClick={() => api()?.fit(ms(), tf)}>{label}</button>
        ))}
      </div>
      <input ref={dateRef} type="date" className="w-0 h-0 opacity-0 pointer-events-none" tabIndex={-1} aria-label="Tarih" onChange={(e) => e.target.valueAsNumber && api()?.goTo(e.target.valueAsNumber)} />
      {!mobile && <Clock />}
      {!mobile && <button className="btn text-mute" title="Fiyat ölçeğini otomatik ayarla" onClick={() => api()?.autoPrice()}>Oto</button>}
      {!mobile && <button className={`btn ${percentScale ? 'btn-on' : 'text-mute'}`} title="Yüzde ölçeği" onClick={() => set({ percentScale: !percentScale })}>%</button>}
      {!mobile && <button className={`btn ${logScale ? 'btn-on' : 'text-mute'}`} title="Logaritmik ölçek" onClick={() => set({ logScale: !logScale })}>Log</button>}
      <Menu icon={SlidersHorizontal} label="Grafik işlemleri" up on={mobile && (percentScale || logScale)}>{(close) => {
        const go = (fn: () => void) => () => (close(), fn())
        const zoom = (label: string, I: LucideIcon, fn: () => void) => <button className="flex-1 h-9 rounded-md flex items-center justify-center hover:bg-line" title={label} aria-label={label} onClick={fn}><I size={16} /></button>
        return (
          <>
            <MenuTitle>Yakınlaştırma · fiyat ölçeği</MenuTitle>
            <div className="flex mx-2 p-0.5 rounded-lg bg-bg">
              {zoom('Uzaklaştır', ZoomOut, () => api()?.zoom(0.7))}{zoom('Yakınlaştır', ZoomIn, () => api()?.zoom(1.4))}
              {zoom('Fiyat ölçeğini daralt', FoldVertical, () => api()?.scalePrice(1.25))}{zoom('Fiyat ölçeğini genişlet', UnfoldVertical, () => api()?.scalePrice(0.8))}
            </div>
            {mobile && <MenuRow icon={MoveVertical} onClick={go(() => api()?.autoPrice())}>Fiyatı otomatik sığdır</MenuRow>}
            {mobile && <MenuRow icon={Percent} on={percentScale} onClick={go(() => set({ percentScale: !percentScale }))}>Yüzde ölçeği</MenuRow>}
            {mobile && <MenuRow icon={ChartSpline} on={logScale} onClick={go(() => set({ logScale: !logScale }))}>Logaritmik ölçek</MenuRow>}
            <div className="border-t border-line my-1.5" />
            <MenuRow icon={ChevronsRight} onClick={go(() => api()?.toLatest())}>Son muma git</MenuRow>
            <MenuRow icon={CalendarSearch} onClick={() => (dateRef.current?.showPicker?.(), close())}>Tarihe git</MenuRow>
            <MenuRow icon={RotateCcw} onClick={go(() => api()?.reset())}>Görünümü sıfırla</MenuRow>
            <MenuRow icon={StickyNote} onClick={go(editNote)}>Sembol notu</MenuRow>
            <MenuRow icon={Camera} onClick={go(() => api()?.screenshot())}>Resim olarak kaydet</MenuRow>
            <MenuRow icon={Maximize} onClick={go(() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()))}>Tam ekran</MenuRow>
          </>
        )
      }}</Menu>
    </footer>
  )
}
