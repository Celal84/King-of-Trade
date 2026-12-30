import { parseNum } from '../lib/num'
import { useEffect, useMemo, useState } from 'react'
import { Maximize2 } from 'lucide-react'
import Modal from './Modal'
import Heatmap from './Heatmap'
import News from './News'
import MarketHealth from './MarketHealth'
import Posture from './Posture'
import Cot from './Cot'
import { useApp } from '../store/app'
import { INDEX_LIST, INDEX_MEMBERS, getSymbol } from '../data/symbols'
import { RATES, bistAll, getCalendar, getRates, type CalendarRow, type StockRow } from '../lib/marketData'
import { fmt, fmtBig } from '../lib/candles'

type Tab = 'sum' | 'posture' | 'cot' | 'health' | 'map' | 'cal' | 'news' | 'fx'
const TABS: [Tab, string][] = [['sum', 'Özet'], ['posture', 'Duruş'], ['health', 'Sağlık'], ['cot', 'Pozisyon'], ['map', 'Harita'], ['cal', 'Takvim'], ['news', 'Haberler'], ['fx', 'Çevirici']]
const STRIP = ['XU100.IS', 'XU030.IS', 'XBANK.IS', 'USDTRY=X', 'EURTRY=X', 'GAUTRY', 'GC=F', 'BZ=F']
const signed = (v: number) => `${v >= 0 ? '+' : ''}${fmt(v, 2)}%`
const tone = (v: number) => (v >= 0 ? 'text-up' : 'text-down')
const REFRESH = 15_000

function useBist() {
  const [rows, setRows] = useState<StockRow[] | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    const run = () => !document.hidden && bistAll().then((r) => alive && (setRows(r), setErr(false)), () => alive && setErr(true))
    run()
    const id = setInterval(run, REFRESH)
    return () => {
      alive = false
      clearInterval(id)
    }
  }, [])
  return { rows, err }
}

function Movers({ title, rows, value, onPick }: { title: string; rows: StockRow[]; value: (r: StockRow) => string; onPick: (code: string) => void }) {
  return (
    <section>
      <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">{title}</h4>
      <ul>
        {rows.map((r) => (
          <li key={r.code} className="flex items-center gap-2 h-6 cursor-pointer hover:bg-line/50 tabular-nums" onClick={() => onPick(r.code)}>
            <b className="flex-1">{r.code}</b><span>{fmt(r.price)}</span><span className={`w-16 text-right ${tone(r.change)}`}>{value(r)}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Summary({ rows, onPick }: { rows: StockRow[]; onPick: (code: string) => void }) {
  const prices = useApp((s) => s.prices)
  const set = useApp((s) => s.set)
  const setSymbol = useApp((s) => s.setSymbol)
  const [rates, setRates] = useState<Awaited<ReturnType<typeof getRates>>>({})
  useEffect(() => {
    // Şeritteki semboller fiyat beslemesine eklenir
    set({ watchSymbols: STRIP })
    getRates().then(setRates, () => undefined)
  }, [set])
  const liquid = useMemo(() => rows.filter((r) => r.turnover > 0), [rows])
  const top = (f: (a: StockRow, b: StockRow) => number) => [...liquid].sort(f).slice(0, 7)
  const sectors = useMemo(() => {
    const m = new Map<string, { cap: number; w: number; n: number }>()
    for (const r of rows) {
      const s = getSymbol(`${r.code}.IS`).sector
      if (!s || !r.cap) continue
      const x = m.get(s) ?? { cap: 0, w: 0, n: 0 }
      m.set(s, { cap: x.cap + r.cap, w: x.w + r.change * r.cap, n: x.n + 1 })
    }
    return [...m].map(([name, x]) => ({ name, change: x.w / x.cap, n: x.n })).sort((a, b) => b.change - a.change)
  }, [rows])
  const [up, down] = [rows.filter((r) => r.change > 0).length, rows.filter((r) => r.change < 0).length]
  return (
    <div className="p-2 space-y-3 text-xs">
      <div className="grid grid-cols-2 gap-1">
        {STRIP.map((s) => {
          const q = prices[s]
          return (
            <button key={s} className="p-1.5 rounded border border-line text-left hover:bg-line/50" onClick={() => (setSymbol(s), onPick(''))}>
              <div className="text-mute text-[10px] truncate">{getSymbol(s).name}</div>
              <div className="flex justify-between tabular-nums"><b>{fmt(q?.price)}</b>{q && <span className={tone(q.change)}>{signed(q.change)}</span>}</div>
            </button>
          )
        })}
      </div>
      <div>
        <div className="flex justify-between text-[10px] text-mute mb-1"><span className="text-up">Yükselen {up}</span><span>Değişmeyen {rows.length - up - down}</span><span className="text-down">Düşen {down}</span></div>
        <div className="flex h-1.5 rounded overflow-hidden bg-line"><i className="bg-up" style={{ width: `${(up / rows.length) * 100}%` }} /><i className="bg-down ml-auto" style={{ width: `${(down / rows.length) * 100}%` }} /></div>
      </div>
      <Movers title="En Çok Yükselenler" rows={top((a, b) => b.change - a.change)} value={(r) => signed(r.change)} onPick={onPick} />
      <Movers title="En Çok Düşenler" rows={top((a, b) => a.change - b.change)} value={(r) => signed(r.change)} onPick={onPick} />
      <Movers title="İşlem Hacmi En Yüksek (₺)" rows={top((a, b) => b.turnover - a.turnover)} value={(r) => fmtBig(r.turnover)} onPick={onPick} />
      <section>
        <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">Faiz ve Tahvil</h4>
        <dl className="divide-y divide-line">
          {RATES.map(([k, l]) => <div key={k} className="flex justify-between py-1"><dt className="text-mute">{l}</dt><dd className="tabular-nums">{fmt(rates[k]?.[0], 2)}</dd></div>)}
        </dl>
      </section>
      <section>
        <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">Sektörler (piyasa değeri ağırlıklı)</h4>
        <dl className="divide-y divide-line">
          {sectors.map((s) => <div key={s.name} className="flex justify-between py-1"><dt className="text-mute truncate">{s.name} <span className="text-[10px]">({s.n})</span></dt><dd className={`tabular-nums ${tone(s.change)}`}>{signed(s.change)}</dd></div>)}
        </dl>
      </section>
    </div>
  )
}

function MapTab({ rows, onPick }: { rows: StockRow[]; onPick: (code: string) => void }) {
  const [group, setGroup] = useState('XU030')
  const [full, setFull] = useState(false)
  const members = INDEX_MEMBERS[group]
  const shown = useMemo(() => rows.filter((r) => members?.has(`${r.code}.IS`)), [rows, members])
  const select = (
    <select className="inp h-7 text-xs" value={group} aria-label="Endeks" onChange={(e) => setGroup(e.target.value)}>
      {INDEX_LIST.map(([c, n]) => <option key={c} value={c}>{n} ({INDEX_MEMBERS[c].size})</option>)}
    </select>
  )
  return (
    <div className="p-2 space-y-2 text-xs flex flex-col h-full min-h-[420px]">
      <div className="flex gap-1">{select}<button className="btn h-7 border border-line" onClick={() => setFull(true)} aria-label="Haritayı büyüt"><Maximize2 size={13} /></button></div>
      <div className="flex-1 min-h-0"><Heatmap rows={shown} onPick={onPick} /></div>
      <p className="text-[10px] text-mute">Kutu büyüklüğü piyasa değeri, renk günlük değişim (±%5'te en koyu).</p>
      {full && <Modal title="Isı Haritası" wide onClose={() => setFull(false)}><div className="space-y-2">{select}<div className="h-[70vh]"><Heatmap rows={shown} onPick={(c) => (setFull(false), onPick(c))} /></div></div></Modal>}
    </div>
  )
}

function CalendarTab({ onPick }: { onPick: (code: string) => void }) {
  const [rows, setRows] = useState<CalendarRow[] | null>(null)
  const [kind, setKind] = useState<'Bilanço' | 'Temettü'>('Bilanço')
  useEffect(() => {
    getCalendar().then(setRows, () => setRows([]))
  }, [])
  const list = (rows ?? []).filter((r) => r.kind === kind).slice(0, 150)
  return (
    <div className="p-2 space-y-2 text-xs">
      <div className="flex gap-1">
        {(['Bilanço', 'Temettü'] as const).map((k) => <button key={k} className={`btn h-7 border border-line ${kind === k ? 'btn-on' : ''}`} onClick={() => setKind(k)}>{k === 'Bilanço' ? 'Bilanço açıklamaları' : 'Temettü tarihleri'}</button>)}
      </div>
      {!rows ? <p className="text-mute">Yükleniyor…</p> : list.length === 0 ? <p className="text-mute">Yaklaşan kayıt yok.</p> : (
        <ul className="divide-y divide-line">
          {list.map((r) => (
            <li key={r.code + r.at} className="flex items-center gap-2 h-7 cursor-pointer hover:bg-line/50" onClick={() => onPick(r.code)}>
              <span className="w-20 text-mute tabular-nums">{new Date(r.at).toLocaleDateString('tr-TR')}</span><b>{r.code}</b><span className="text-mute truncate">{getSymbol(`${r.code}.IS`).name}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="text-[10px] text-mute">Tarihler beklenen tarihlerdir; şirket duyurusuyla değişebilir. Ekonomik veri takvimi için ücretsiz bir kaynak bulunamadı.</p>
    </div>
  )
}

const UNITS: [string, string][] = [['TRY', 'Türk Lirası'], ['USD', 'ABD Doları'], ['EUR', 'Euro'], ['GBP', 'Sterlin'], ['XAU', 'Gram Altın']]
function Converter() {
  const prices = useApp((s) => s.prices)
  const set = useApp((s) => s.set)
  const [amount, setAmount] = useState('1000')
  const [from, setFrom] = useState('USD')
  useEffect(() => set({ watchSymbols: ['USDTRY=X', 'EURTRY=X', 'GBPTRY=X', 'GAUTRY'] }), [set])
  // Her birimin TL karşılığı
  const rate: Record<string, number | undefined> = { TRY: 1, USD: prices['USDTRY=X']?.price, EUR: prices['EURTRY=X']?.price, GBP: prices['GBPTRY=X']?.price, XAU: prices.GAUTRY?.price }
  const v = parseNum(amount)
  const tl = isFinite(v) && rate[from] ? v * rate[from]! : undefined
  return (
    <div className="p-2 space-y-2 text-xs">
      <div className="flex gap-1">
        <input className="inp" inputMode="decimal" value={amount} aria-label="Tutar" onChange={(e) => setAmount(e.target.value)} />
        <select className="inp w-36" value={from} aria-label="Birim" onChange={(e) => setFrom(e.target.value)}>{UNITS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>
      <dl className="divide-y divide-line">
        {UNITS.filter(([k]) => k !== from).map(([k, l]) => <div key={k} className="flex justify-between py-1.5"><dt className="text-mute">{l}</dt><dd className="tabular-nums font-semibold">{tl !== undefined && rate[k] ? fmt(tl / rate[k]!, k === 'XAU' ? 4 : 2) : '—'}</dd></div>)}
      </dl>
      <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide pt-2">Çapraz Kurlar</h4>
      <table className="w-full tabular-nums text-[11px]">
        <thead><tr className="text-mute"><th />{UNITS.slice(0, 4).map(([k]) => <th key={k} className="text-right font-normal">{k}</th>)}</tr></thead>
        <tbody>
          {UNITS.slice(0, 4).map(([a]) => (
            <tr key={a} className="border-t border-line/60"><td className="py-1 text-mute">1 {a}</td>
              {UNITS.slice(0, 4).map(([b]) => <td key={b} className="text-right">{a === b ? '—' : rate[a] && rate[b] ? fmt(rate[a]! / rate[b]!, 4) : '…'}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Piyasa sekmesi: özet, ısı haritası, takvim, haberler ve döviz çevirici. */
export default function Market({ onPick }: { onPick?: () => void }) {
  const [tab, setTab] = useState<Tab>('sum')
  const setSymbol = useApp((s) => s.setSymbol)
  const { rows, err } = useBist()
  const pick = (code: string) => {
    if (code) setSymbol(`${code}.IS`)
    onPick?.()
  }
  const needRows = tab === 'sum' || tab === 'map'
  return (
    <div className="flex flex-col h-full min-h-0">
      <div className="flex border-b border-line shrink-0 overflow-x-auto no-scrollbar">
        {TABS.map(([k, l]) => <button key={k} className={`tab flex-1 px-2 ${tab === k ? 'tab-on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        {needRows && err && !rows ? <p className="p-3 text-xs text-down">Piyasa verisi alınamadı.</p>
          : needRows && !rows ? <p className="p-3 text-xs text-mute">Yükleniyor…</p>
            : tab === 'sum' ? <Summary rows={rows!} onPick={pick} /> : tab === 'map' ? <MapTab rows={rows!} onPick={pick} />
              : tab === 'posture' ? <Posture /> : tab === 'cot' ? <Cot onPick={() => pick('')} /> : tab === 'health' ? <MarketHealth /> : tab === 'cal' ? <CalendarTab onPick={pick} /> : tab === 'news' ? <News /> : <Converter />}
      </div>
    </div>
  )
}
