import { BarChart3, Bell, Columns2, Columns3, Crown, GitCompareArrows, Grid3x3, History, LayoutGrid, List, Maximize, MoreHorizontal, PencilRuler, RefreshCw, Save, Search, Settings, Square, SwatchBook } from 'lucide-react'
import pkg from '../../package.json'
import { usePick } from '../store/app'
import { useReplay } from '../store/replay'
import { displayName } from '../data/symbols'
import { useUpdate } from '../hooks/useUpdate'
import Menu, { MenuRow, MenuTitle } from './Menu'
import { TF_LABEL, TIMEFRAMES, type CandleKind, type Ccy, type Layout, type Timeframe } from '../types'

const KINDS: [CandleKind, string][] = [['candle', 'Mum'], ['hollow', 'İçi boş'], ['heikin', 'Heikin'], ['line', 'Çizgi'], ['area', 'Alan']]
const CCYS: [Ccy, string][] = [['ORG', 'Kendi'], ['TRY', '₺'], ['USD', '$'], ['EUR', '€']]
const LAYOUTS: [Layout, typeof Square][] = [['1x1', Square], ['1x2', Columns2], ['1x3', Columns3], ['2x2', LayoutGrid], ['2x3', Grid3x3]]
const QUICK: Timeframe[] = ['15m', '1h', '4h', '1d', '1w']

interface Props {
  mobile: boolean
  onSearch: () => void
  onIndicators: () => void
  onCompare: () => void
  onAlerts: () => void
  onSettings: () => void
  /** Yatay telefon düzeninde liste panelini açıp kapatır. */
  onList?: () => void
}

/** Üst çubuk: yalnızca sık kullanılanlar görünür; kalan her şey ⋯ menüsündedir. */
export default function TopBar({ mobile, onSearch, onIndicators, onCompare, onAlerts, onSettings, onList }: Props) {
  const { panes, active, tf, candleKind, ccy, layout, compare, templates, tools, saveTemplate, applyTemplate, set } = usePick('panes', 'active', 'tf', 'candleKind', 'ccy', 'layout', 'compare', 'templates', 'tools', 'saveTemplate', 'applyTemplate', 'set')
  const update = useUpdate()
  const replay = useReplay()
  const toggleReplay = () =>
    replay.active ? replay.set({ active: false, playing: false, selecting: false, cursor: -1 }) : replay.set({ active: true, selecting: true, playing: false, cursor: -1, pane: active })
  const template = () => {
    const name = window.prompt('Şablon adı (zaman dilimi, mum tipi ve indikatörler kaydedilir):')?.trim()
    if (name) saveTemplate(name)
  }
  const seg = (on: boolean) => `flex-1 h-8 rounded-md text-xs flex items-center justify-center ${on ? 'bg-acc text-white' : 'text-mute hover:text-txt'}`
  const others = TIMEFRAMES.filter((t) => mobile || !QUICK.includes(t))
  return (
    <header className="flex items-center gap-1 h-12 px-2 bg-panel border-b border-line overflow-x-auto no-scrollbar shrink-0">
      <div className="flex items-center gap-1.5 mr-1 shrink-0">
        <Crown size={18} className="text-yellow-400" />
        <span className="leading-tight whitespace-nowrap font-semibold text-[13px] max-md:text-[11px] md:flex md:items-baseline md:gap-1.5">King of Trade<span className="block text-mute font-normal text-[10px]">v{pkg.version}</span></span>
      </div>
      {onList && <button className="btn" onClick={onList} aria-label="Liste ve paneller"><List size={16} /></button>}
      <button className="btn bg-line/60 px-3" onClick={onSearch} title="Sembol ara (Ctrl+K)"><Search size={14} className="text-mute" /> <span className="font-semibold text-[13px]">{displayName(panes[active])}</span></button>
      {!mobile && <div className="flex ml-1">{QUICK.map((t) => <button key={t} className={`btn ${tf === t ? 'btn-on' : 'text-mute'}`} onClick={() => set({ tf: t })}>{TF_LABEL[t]}</button>)}</div>}
      <select className={`h-8 rounded-md bg-transparent text-xs outline-none px-1 shrink-0 ${mobile || !QUICK.includes(tf) ? 'text-[#7ea0ff] font-medium' : 'text-mute'}`} aria-label="Zaman dilimi" value={mobile || !QUICK.includes(tf) ? tf : ''} onChange={(e) => e.target.value && set({ tf: e.target.value as Timeframe })}>
        {!mobile && QUICK.includes(tf) && <option value="">Diğer</option>}
        {others.map((t) => <option key={t} value={t}>{TF_LABEL[t]}</option>)}
      </select>
      <div className="flex items-center gap-0.5 ml-auto pl-1">
        <button className="btn" onClick={onIndicators} title="İndikatör" aria-label="İndikatör"><BarChart3 size={16} />{!mobile && 'İndikatör'}</button>
        <button className={`btn ${tools ? 'btn-on' : ''}`} onClick={() => set({ tools: !tools })} title="Çizim araçları" aria-label="Çizim araçları"><PencilRuler size={16} />{!mobile && 'Çizim'}</button>
        {!mobile && <button className="btn" onClick={onAlerts}><Bell size={16} /> Alarm</button>}
        {!mobile && update.version && <button className="btn btn-on" onClick={update.run}><RefreshCw size={14} className={update.busy ? 'animate-spin' : ''} /> Güncelle v{update.version}</button>}
        <Menu icon={MoreHorizontal} label="Diğer seçenekler" on={!!compare.length || replay.active || ccy !== 'ORG' || (mobile && !!update.version)}>{(close) => {
          const go = (fn: () => void) => () => (close(), fn())
          return (
            <>
              <MenuTitle>Para birimi</MenuTitle>
              <div className="flex mx-2 p-0.5 rounded-lg bg-bg">{CCYS.map(([k, l]) => <button key={k} className={seg(ccy === k)} onClick={() => set({ ccy: k })}>{l}</button>)}</div>
              <MenuTitle>Grafik tipi</MenuTitle>
              <div className="flex mx-2 p-0.5 rounded-lg bg-bg">{KINDS.map(([k, l]) => <button key={k} className={seg(candleKind === k)} onClick={() => set({ candleKind: k })}>{l}</button>)}</div>
              {!mobile && <><MenuTitle>Ekran düzeni</MenuTitle><div className="flex mx-2 p-0.5 rounded-lg bg-bg">{LAYOUTS.map(([l, I]) => <button key={l} className={seg(layout === l)} title={l} aria-label={`Düzen ${l}`} onClick={() => set({ layout: l })}><I size={15} /></button>)}</div></>}
              <div className="border-t border-line my-1.5" />
              <MenuRow icon={GitCompareArrows} on={!!compare.length} onClick={go(onCompare)}>Karşılaştır{compare.length ? ` (${compare.length})` : ''}</MenuRow>
              <MenuRow icon={History} on={replay.active} onClick={go(toggleReplay)}>Geçmişi oynat</MenuRow>
              <MenuRow icon={Save} onClick={go(template)}>Şablon olarak kaydet</MenuRow>
              {templates.map((t, i) => <MenuRow key={t.name} icon={SwatchBook} onClick={go(() => applyTemplate(i))}>{t.name}</MenuRow>)}
              {onList && <MenuRow icon={Maximize} onClick={go(() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()))}>Tam ekran</MenuRow>}
              <div className="border-t border-line my-1.5" />
              {mobile && <MenuRow icon={Bell} onClick={go(onAlerts)}>Alarmlar</MenuRow>}
              <MenuRow icon={RefreshCw} on={!!update.version} onClick={go(update.run)}>{update.version ? `Güncelle (v${update.version})` : 'Güncelle / yeniden yükle'}</MenuRow>
              <MenuRow icon={Settings} onClick={go(onSettings)}>Ayarlar</MenuRow>
            </>
          )
        }}</Menu>
        {!mobile && <button className="btn" onClick={onSettings} aria-label="Ayarlar"><Settings size={16} /></button>}
      </div>
    </header>
  )
}
