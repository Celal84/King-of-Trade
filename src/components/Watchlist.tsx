import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeftRight, BellPlus, ChevronDown, ChevronRight, ChevronUp, Flag, Info, LineChart, ListPlus, MoreVertical, Pencil, Plus, Star, Trash2, type LucideIcon } from 'lucide-react'
import { INDEX_LIST, INDEX_MEMBERS, SYMBOLS, displayName, getSymbol, isIndex } from '../data/symbols'
import { SECTION, isSection, useApp, usePick, useFavorites, useListEntries } from '../store/app'
import SymbolSearch from './SymbolSearch'
import SymbolDetail from './SymbolDetail'
import Stories from './Stories'
import Tick from './Tick'
import { fmt } from '../lib/candles'
import type { Category } from '../types'

const TABS: [Category | 'FAV', string][] = [['FAV', 'Listelerim'], ['BIST', 'BIST'], ['EMTIA', 'Emtia & Döviz'], ['SENTETIK', 'Sentetik']]
const FLAGS = ['#ef5350', '#ff9800', '#26a69a', '#2962ff', '#e040fb']
const HOLD_MS = 500
// Dokunmatik ekranda tarayıcının sürükle-bırak hareketi basılı tutma menüsüyle çakışır; sürükleme yalnızca farede açık
const MOUSE = window.matchMedia('(hover: hover)').matches

interface RowEvents {
  press: (e: React.PointerEvent, symbol: string, index: number) => void
  slide: (e: React.PointerEvent, symbol: string) => void
  release: () => void
  menu: (symbol: string, index: number, x: number, y: number) => void
  click: (symbol: string) => void
  trade: (symbol: string) => void
  alarm: (symbol: string) => void
  remove: (symbol: string, index: number) => void
  drag: (index: number) => void
  drop: (index: number) => void
}

/** Liste satırı: yalnızca kendi fiyatına abonedir; ekran dışındaki satırların yerleşimi ve çizimi tarayıcıda atlanır. */
const Row = memo(function Row({ symbol, index, current, flag, open, draggable, on }: { symbol: string; index: number; current: boolean; flag?: string; open: boolean; draggable: boolean; on: RowEvents }) {
  const q = useApp((st) => st.prices[symbol])
  const abs = q ? q.price - q.price / (1 + q.change / 100) : undefined
  const tone = (q?.change ?? 0) >= 0 ? 'text-up' : 'text-down'
  const dnd = draggable ? { draggable: true, onDragStart: () => on.drag(index), onDragOver: (e: React.DragEvent) => e.preventDefault(), onDrop: () => on.drop(index) } : {}
  return (
    <li {...dnd} title={getSymbol(symbol).name} className="relative overflow-hidden border-b border-line/40" style={{ touchAction: 'pan-y', WebkitTouchCallout: 'none', contentVisibility: 'auto', containIntrinsicSize: 'auto 41px' }}
      onPointerDown={(e) => on.press(e, symbol, index)} onPointerMove={(e) => on.slide(e, symbol)} onPointerUp={on.release} onPointerCancel={on.release} onPointerLeave={on.release}
      onContextMenu={(e) => (e.preventDefault(), on.menu(symbol, index, e.clientX, e.clientY))} onClick={() => on.click(symbol)}>
      <div className={`group flex items-center gap-2 pl-1 pr-2 h-10 cursor-pointer transition-transform hover:bg-line/50 ${current ? 'bg-line/60' : ''} ${open ? '-translate-x-[132px]' : ''}`}>
        <span className="w-1 h-4 rounded" style={{ background: flag ?? 'transparent' }} />
        <span className="flex-1 min-w-0 truncate text-[13px] font-semibold">{displayName(symbol)}</span>
        <Tick value={q?.price} className="w-20 text-right text-xs tabular-nums">{fmt(q?.price)}</Tick>
        <span className={`w-14 text-right text-[11px] tabular-nums ${tone}`}>{abs !== undefined ? `${abs >= 0 ? '+' : ''}${fmt(abs, 2)}` : ''}</span>
        <span className={`w-16 text-right text-xs tabular-nums ${tone}`}>{q ? `${q.change >= 0 ? '+' : ''}${fmt(q.change, 2)}%` : ''}</span>
        <button className="w-4 text-mute [@media(hover:none)]:hidden opacity-0 group-hover:opacity-100" aria-label={`${displayName(symbol)} menüsü`}
          onClick={(e) => (e.stopPropagation(), on.menu(symbol, index, e.clientX, e.clientY))}><MoreVertical size={13} /></button>
      </div>
      {open && (
        <div className="absolute inset-y-0 right-0 w-[132px] flex items-center justify-around bg-bg" onClick={(e) => e.stopPropagation()}>
          <button className="w-7 h-7 rounded-full bg-acc text-white flex items-center justify-center" aria-label="İşlem" onClick={() => on.trade(symbol)}><ArrowLeftRight size={14} /></button>
          <button className="w-7 h-7 rounded-full bg-[#ff9800] text-white flex items-center justify-center" aria-label="Alarm ekle" onClick={() => on.alarm(symbol)}><BellPlus size={14} /></button>
          <button className="w-7 h-7 rounded-full bg-down text-white flex items-center justify-center" aria-label="Kaldır" onClick={() => on.remove(symbol, index)}><Trash2 size={14} /></button>
        </div>
      )}
    </li>
  )
})

export default function Watchlist({ onPick }: { onPick?: () => void }) {
  const [tab, setTab] = useState<Category | 'FAV'>('FAV')
  const [group, setGroup] = useState('XU030')
  const { panes, active, lists, listIdx, setSymbol, toggleFavorite, addList, renameList, removeList, addSection, renameSection, removeEntry, moveEntry, flags, setFlag, set } = usePick('panes', 'active', 'lists', 'listIdx', 'setSymbol', 'toggleFavorite', 'addList', 'renameList', 'removeList', 'addSection', 'renameSection', 'removeEntry', 'moveEntry', 'flags', 'setFlag', 'set')
  const favorites = useFavorites()
  const entries = useListEntries()
  const [adding, setAdding] = useState(false)
  const [detail, setDetail] = useState<string | null>(null)
  const [closed, setClosed] = useState<string[]>([])
  const [drag, setDrag] = useState<number | null>(null)
  const [menu, setMenu] = useState<{ symbol: string; index: number; x: number; y: number } | null>(null)
  const [swiped, setSwiped] = useState<string | null>(null)
  const touch = useRef<{ x: number; y: number; timer?: ReturnType<typeof setTimeout> } | null>(null)
  const skipClick = useRef(false)
  // Parmağı kaldırınca oluşan tıklama, yeni açılan menüyü kapatmasın
  const menuAt = useRef(0)
  const fav = tab === 'FAV'
  const release = () => {
    clearTimeout(touch.current?.timer)
    touch.current = null
  }
  /** Basılı tutma menüyü açar. */
  const press = (e: React.PointerEvent, symbol: string, index: number) => {
    const { clientX: x, clientY: y } = e
    skipClick.current = false
    touch.current = { x, y, timer: setTimeout(() => ((skipClick.current = true), (menuAt.current = Date.now()), setMenu({ symbol, index, x, y })), HOLD_MS) }
  }
  /** Sola kaydırma hızlı işlem düğmelerini açar, sağa kaydırma kapatır. */
  const slide = (e: React.PointerEvent, symbol: string) => {
    const t = touch.current
    if (!t) return
    const [dx, dy] = [e.clientX - t.x, e.clientY - t.y]
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) clearTimeout(t.timer)
    if (Math.abs(dy) > 24 || Math.abs(dx) < 36) return
    skipClick.current = true
    setSwiped(dx < 0 ? symbol : null)
    release()
  }
  const item = (I: LucideIcon, label: string, fn: () => void, cls = '') => (
    <li><button className={`flex items-center gap-2 w-full px-3 py-1.5 hover:bg-line text-left ${cls}`} onClick={() => (fn(), setMenu(null))}><I size={14} /> {label}</button></li>
  )
  // Satırlar yalnızca kendi fiyatı değişince çizilsin diye işleyiciler sabit bir nesneyle geçer
  const latest = useRef<RowEvents>(null!)
  latest.current = {
    press, slide, release,
    menu: (symbol, index, x, y) => setMenu({ symbol, index, x, y }),
    click: (symbol) => {
      if (skipClick.current) return void (skipClick.current = false)
      if (swiped === symbol) return setSwiped(null)
      setSymbol(symbol)
      setDetail(symbol)
      onPick?.()
    },
    trade: (symbol) => (set({ txForm: { symbol } }), setSwiped(null)),
    alarm: (symbol) => (set({ alertSymbol: symbol }), setSwiped(null)),
    remove: (symbol, index) => ((fav ? removeEntry(index) : favorites.includes(symbol) && toggleFavorite(symbol)), setSwiped(null)),
    drag: setDrag,
    drop: (index) => (drag !== null && drag !== index && moveEntry(drag, index), setDrag(null)),
  }
  const on = useMemo(() => new Proxy({} as RowEvents, { get: (_, k) => (...a: unknown[]) => (latest.current[k as keyof RowEvents] as (...x: unknown[]) => void)(...a) }), [])
  const list = useMemo(() => {
    if (tab === 'FAV') return favorites.map(getSymbol)
    if (tab !== 'BIST') return SYMBOLS.filter((s) => s.category === tab)
    if (group === 'INDEX') return SYMBOLS.filter((s) => isIndex(s.symbol))
    const members = group === 'ALL' ? null : INDEX_MEMBERS[group]
    return SYMBOLS.filter((s) => s.category === 'BIST' && !isIndex(s.symbol) && (!members || members.has(s.symbol)))
  }, [tab, favorites, group])
  useEffect(() => set({ watchSymbols: list.map((s) => s.symbol) }), [list, set])
  const ask = (title: string, initial = '') => window.prompt(title, initial)?.trim()
  /** Görüntülenecek satırlar: kendi listemde bölümler ve kapalı bölümler dikkate alınır. */
  const rows = useMemo(() => {
    if (tab !== 'FAV') return list.map((s, index) => ({ entry: s.symbol, index }))
    let hidden = false
    return entries.flatMap((entry, index) => {
      if (isSection(entry)) hidden = closed.includes(entry.slice(SECTION.length))
      return isSection(entry) || !hidden ? [{ entry, index }] : []
    })
  }, [tab, list, entries, closed])
  return (
    <div className="flex flex-col min-h-0 h-full">
      <div className="flex overflow-x-auto no-scrollbar border-b border-line shrink-0">
        {TABS.map(([k, l]) => <button key={k} className={`tab ${tab === k ? 'tab-on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'FAV' && <Stories className="px-2 pt-2 pb-1 border-b border-line shrink-0" />}
      {tab === 'FAV' && (
        <div className="flex items-center border-b border-line shrink-0">
          <select className="inp h-7 text-xs rounded-none border-0 flex-1" value={listIdx} onChange={(e) => set({ listIdx: +e.target.value })}>
            {lists.map((l, i) => <option key={i} value={i}>{l.name} ({l.symbols.filter((x) => !isSection(x)).length})</option>)}
          </select>
          <button className="btn h-7" title="Sembol ekle" aria-label="Sembol ekle" onClick={() => setAdding(true)}><Plus size={15} /></button>
          <button className="btn h-7" title="Bölüm ekle" aria-label="Bölüm ekle" onClick={() => { const n = ask('Bölüm adı:'); if (n) addSection(n) }}><ListPlus size={15} /></button>
          <select className="inp h-7 w-9 px-1 text-xs rounded-none border-0" value="" title="Liste işlemleri" aria-label="Liste işlemleri" onChange={(e) => {
            const v = e.target.value
            if (v === 'new') { const n = ask('Yeni liste adı:'); if (n) addList(n) }
            if (v === 'rename') { const n = ask('Liste adı:', lists[listIdx]?.name); if (n) renameList(n) }
            if (v === 'delete' && confirm(`"${lists[listIdx]?.name}" listesi silinsin mi?`)) removeList()
          }}>
            <option value="">⋯</option>
            <option value="new">Yeni liste</option>
            <option value="rename">Listeyi yeniden adlandır</option>
            {lists.length > 1 && <option value="delete">Listeyi sil</option>}
          </select>
        </div>
      )}
      {tab === 'BIST' && (
        <select className="inp h-7 text-xs rounded-none border-x-0 border-t-0 shrink-0" value={group} onChange={(e) => setGroup(e.target.value)}>
          <option value="INDEX">Endeksler</option>
          <option value="ALL">Tüm hisseler ({SYMBOLS.filter((s) => s.category === 'BIST').length - INDEX_LIST.length})</option>
          {INDEX_LIST.map(([c, n]) => <option key={c} value={c}>{n} ({INDEX_MEMBERS[c].size})</option>)}
        </select>
      )}
      <div className="flex px-2 py-1 text-[10px] text-mute border-b border-line shrink-0"><span className="flex-1">Sembol</span><span className="w-20 text-right">Son</span><span className="w-14 text-right">Değ</span><span className="w-16 text-right">Değ%</span><span className="w-4" /></div>
      <ul className="overflow-y-auto flex-1 select-none" onScroll={() => swiped && setSwiped(null)}>
        {list.length === 0 && entries.length === 0 && <li className="p-3 text-xs text-mute">Liste boş. Üstteki + ile sembol ekleyin.</li>}
        {rows.map(({ entry, index }) => {
          const dnd = fav && MOUSE ? {
            draggable: true,
            onDragStart: () => setDrag(index),
            onDragOver: (e: React.DragEvent) => e.preventDefault(),
            onDrop: () => (drag !== null && drag !== index && moveEntry(drag, index), setDrag(null)),
          } : {}
          if (isSection(entry)) {
            const name = entry.slice(SECTION.length)
            const shut = closed.includes(name)
            return (
              <li key={entry} {...dnd} className="group flex items-center gap-1 px-2 py-1.5 text-[10px] uppercase tracking-wide text-mute border-b border-line cursor-pointer"
                onClick={() => setClosed(shut ? closed.filter((x) => x !== name) : [...closed, name])}>
                {shut ? <ChevronRight size={12} /> : <ChevronDown size={12} />}
                <span className="flex-1">{name}</span>
                <button aria-label="Bölümü yukarı taşı" onClick={(e) => (e.stopPropagation(), index > 0 && moveEntry(index, index - 1))}><ChevronUp size={12} /></button>
                <button aria-label="Bölümü aşağı taşı" onClick={(e) => (e.stopPropagation(), moveEntry(index, index + 1))}><ChevronDown size={12} /></button>
                <button aria-label="Bölümü yeniden adlandır" onClick={(e) => { e.stopPropagation(); const n = ask('Bölüm adı:', name); if (n) renameSection(name, n) }}><Pencil size={12} /></button>
                <button aria-label="Bölümü sil" onClick={(e) => (e.stopPropagation(), removeEntry(index))}><Trash2 size={12} /></button>
              </li>
            )
          }
          return <Row key={entry} symbol={entry} index={index} current={panes[active] === entry} flag={flags[entry]} open={swiped === entry} draggable={fav && MOUSE} on={on} />
        })}
      </ul>
      {menu && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => Date.now() - menuAt.current > 600 && setMenu(null)} onContextMenu={(e) => e.preventDefault()} />
          <ul className="fixed z-50 w-56 bg-panel border border-line rounded-lg shadow-2xl py-1 text-xs" style={{ left: Math.max(4, Math.min(menu.x, window.innerWidth - 232)), top: Math.max(4, Math.min(menu.y, window.innerHeight - 330)) }}>
            <li className="px-3 py-1 text-mute font-semibold">{displayName(menu.symbol)}</li>
            <li className="flex items-center gap-2 px-3 py-1.5"><Flag size={14} /> <span className="flex-1">Bayrak</span>
              {FLAGS.map((c) => <button key={c} className="w-4 h-4 rounded-full" style={{ background: c }} aria-label={`Bayrak ${c}`} onClick={() => (setFlag(menu.symbol, c), setMenu(null))} />)}
              <button className="text-mute" aria-label="Bayrağı kaldır" onClick={() => (setFlag(menu.symbol, null), setMenu(null))}>✕</button>
            </li>
            {fav && item(ListPlus, 'Yukarıya bölüm ekle', () => { const n = ask('Bölüm adı:'); if (n) addSection(n, menu.index) })}
            {fav && item(ChevronUp, 'Yukarı taşı', () => menu.index > 0 && moveEntry(menu.index, menu.index - 1))}
            {fav && item(ChevronDown, 'Aşağı taşı', () => moveEntry(menu.index, menu.index + 1))}
            <li className="border-t border-line my-1" />
            {item(BellPlus, 'Alarm ekle', () => set({ alertSymbol: menu.symbol }))}
            {item(ArrowLeftRight, 'İşlem (portföye ekle / çıkar)', () => set({ txForm: { symbol: menu.symbol } }))}
            {item(LineChart, 'Grafiği aç', () => (setSymbol(menu.symbol), onPick?.()))}
            {item(Info, 'Sembol ekranını aç', () => setDetail(menu.symbol))}
            <li className="border-t border-line my-1" />
            {fav ? item(Trash2, 'Kaldır', () => removeEntry(menu.index), 'text-down')
              : item(Star, favorites.includes(menu.symbol) ? 'Listemden çıkar' : 'Listeme ekle', () => toggleFavorite(menu.symbol))}
          </ul>
        </>
      )}
      {detail && <SymbolDetail symbol={detail} onClose={() => setDetail(null)} />}
      {adding && <SymbolSearch addMode onClose={() => setAdding(false)} />}
    </div>
  )
}
