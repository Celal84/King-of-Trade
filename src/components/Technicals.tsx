import { useEffect, useState } from 'react'
import { MarketRouter } from '../adapters/MarketRouter'
import { TECH_INTERVALS, getTech, ratingLabel, type Action, type Tech, type TechRow } from '../lib/marketData'
import { PIVOT_LEVELS, PIVOT_TYPES, levels } from '../lib/pivot'
import { fmt } from '../lib/candles'

const TONE: Record<Action, string> = { Al: 'text-up', Sat: 'text-down', Nötr: 'text-mute' }
const tone = (v?: number) => (v === undefined || Math.abs(v) <= 0.1 ? 'text-mute' : v > 0 ? 'text-up' : 'text-down')
const ORDER = [5, 3, 1, 0, 2, 4, 6] // S3 S2 S1 P R1 R2 R3
const MARK = ['', 'Güçlü Al', 'Al', 'Tut', 'Sat', 'Güçlü Sat']

function Gauge({ label, value, rows }: { label: string; value?: number; rows?: TechRow[] }) {
  const count = (a: Action) => rows?.filter((r) => r.action === a).length ?? 0
  return (
    <div className="p-2 rounded border border-line text-center">
      <div className="text-mute text-[10px]">{label}</div>
      <div className={`font-semibold ${tone(value)}`}>{ratingLabel(value)}</div>
      <div className="h-1 mt-1 rounded bg-line relative"><i className="absolute -top-0.5 w-1 h-2 rounded bg-txt" style={{ left: `${Math.min(98, Math.max(0, (((value ?? 0) + 1) / 2) * 100))}%` }} /></div>
      {rows && <div className="text-[10px] mt-1"><span className="text-up">Al {count('Al')}</span> · <span className="text-mute">Nötr {count('Nötr')}</span> · <span className="text-down">Sat {count('Sat')}</span></div>}
    </div>
  )
}

const Table = ({ title, rows }: { title: string; rows: TechRow[] }) => (
  <section>
    <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">{title}</h4>
    <dl className="divide-y divide-line">
      {rows.map((r) => <div key={r.name} className="flex py-1"><dt className="flex-1 text-mute">{r.name}</dt><dd className="w-24 text-right tabular-nums">{fmt(r.value, 2)}</dd><dd className={`w-12 text-right ${TONE[r.action]}`}>{r.action}</dd></div>)}
    </dl>
  </section>
)

/** Teknik özet: genel/ortalama/osilatör göstergeleri, ayrıntı tabloları, pivot seviyeleri ve analist hedefi. */
export default function Technicals({ symbol }: { symbol: string }) {
  const [interval, setInterval] = useState('')
  const [tech, setTech] = useState<Tech | null | undefined>(null)
  const [pivots, setPivots] = useState<(number | undefined)[][] | null>(null)
  useEffect(() => {
    let alive = true
    setTech(null)
    getTech(symbol, interval).then((t) => alive && setTech(t), () => alive && setTech(undefined))
    return () => {
      alive = false
    }
  }, [symbol, interval])
  useEffect(() => {
    let alive = true
    setPivots(null)
    // Pivotlar bir önceki günün yüksek/düşük/kapanışından hesaplanır
    MarketRouter.getCandles(symbol, '1d').then((l) => {
      const [prev, cur] = [l[l.length - 2], l[l.length - 1]]
      if (alive && prev && cur) setPivots([0, 1, 5, 2].map((t) => levels(t, { o: prev.open, h: prev.high, l: prev.low, c: prev.close }, cur.open)))
    }).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [symbol])
  if (tech === undefined) return <p className="p-3 text-xs text-mute">Bu sembol için teknik özet verisi yok.</p>
  return (
    <div className="p-2 space-y-3 text-xs">
      <div className="flex gap-1 overflow-x-auto no-scrollbar">
        {TECH_INTERVALS.map(([k, l]) => <button key={k} className={`btn h-7 border border-line ${interval === k ? 'btn-on' : ''}`} onClick={() => setInterval(k)}>{l}</button>)}
      </div>
      {!tech ? <p className="text-mute">Yükleniyor…</p> : (
        <>
          <div className="grid grid-cols-3 gap-1">
            <Gauge label="Özet" value={tech.ratings.all} />
            <Gauge label="Hareketli Ort." value={tech.ratings.ma} rows={tech.averages} />
            <Gauge label="Osilatörler" value={tech.ratings.osc} rows={tech.oscillators} />
          </div>
          {tech.target && (
            <section className="p-2 rounded border border-line">
              <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">Analist Hedef Fiyatı</h4>
              <div className="flex items-baseline gap-2 tabular-nums">
                <span className="text-base font-semibold">{fmt(tech.target.avg, 2)}</span>
                {tech.price !== undefined && <span className={tech.target.avg >= tech.price ? 'text-up' : 'text-down'}>{tech.target.avg >= tech.price ? '+' : ''}{fmt((tech.target.avg / tech.price - 1) * 100, 1)}%</span>}
                {tech.target.mark !== undefined && <span className="ml-auto">{MARK[Math.round(tech.target.mark)] ?? ''}</span>}
              </div>
              <div className="text-mute tabular-nums">En düşük {fmt(tech.target.low, 2)} · En yüksek {fmt(tech.target.high, 2)}</div>
            </section>
          )}
          <Table title="Osilatörler" rows={tech.oscillators} />
          <Table title="Hareketli Ortalamalar" rows={tech.averages} />
        </>
      )}
      {pivots && (
        <section>
          <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">Pivot Noktaları (günlük)</h4>
          <div className="overflow-x-auto">
            <table className="w-full tabular-nums text-[11px]">
              <thead><tr className="text-mute"><th className="text-left font-normal">Tip</th>{ORDER.map((i) => <th key={i} className="text-right font-normal pl-1">{PIVOT_LEVELS[i]}</th>)}</tr></thead>
              <tbody>
                {[0, 1, 5, 2].map((t, r) => (
                  <tr key={t} className="border-t border-line/60"><td className="py-1 text-mute">{PIVOT_TYPES[t]}</td>
                    {ORDER.map((i) => <td key={i} className={`text-right pl-1 ${i === 0 ? 'font-semibold' : i % 2 ? 'text-down' : 'text-up'}`}>{pivots[r][i] === undefined ? '—' : fmt(pivots[r][i], 2)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <p className="text-[10px] text-mute">Göstergeler bilgi amaçlıdır; yatırım tavsiyesi değildir.</p>
    </div>
  )
}
