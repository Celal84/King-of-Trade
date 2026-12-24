import { useEffect, useMemo, useState } from 'react'
import { usePortfolio } from '../store/portfolio'
import { closedTrades, coach, excursion, groupBy, stats, type Stats, type Trade } from '../lib/perf'
import { Snapshot } from '../adapters/snapshot'
import { MarketRouter } from '../adapters/MarketRouter'
import { displayName } from '../data/symbols'
import EquityCurve from './EquityCurve'
import { fmt } from '../lib/candles'

const PERIODS: [string, number][] = [['1 hafta', 7], ['1 ay', 30], ['3 ay', 90], ['1 yıl', 365], ['Tümü', 0]]
const signed = (v: number, d = 0) => `${v >= 0 ? '+' : ''}${fmt(v, d)}`
const tone = (v: number) => (v >= 0 ? 'text-up' : 'text-down')
const pf = (v: number) => (isFinite(v) ? fmt(v, 2) : '∞')

function Breakdown({ title, rows }: { title: string; rows: [string, Stats][] }) {
  if (rows.length < 2 && rows[0]?.[0] === '—') return null
  return (
    <section>
      <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide py-1">{title}</h4>
      <table className="w-full tabular-nums">
        <thead className="text-mute text-[10px]"><tr><th className="text-left font-normal">&nbsp;</th><th className="text-right font-normal">İşlem</th><th className="text-right font-normal">Kazanma</th><th className="text-right font-normal">Ort. R</th><th className="text-right font-normal">Toplam</th></tr></thead>
        <tbody>{rows.map(([k, s]) => (
          <tr key={k} className="border-t border-line/60"><td className="py-1">{k}</td><td className="text-right">{s.n}</td><td className="text-right">%{fmt(s.winRate, 0)}</td><td className="text-right">{s.avgR === undefined ? '—' : signed(s.avgR, 2)}</td><td className={`text-right ${tone(s.total)}`}>{signed(s.total)}</td></tr>
        ))}</tbody>
      </table>
    </section>
  )
}

/** Performans raporu: kapanmış işlemlerden kazanma oranı, beklenti, kâr faktörü, R katları, MFE/MAE ve alışkanlık notları. */
export default function Performance() {
  const txs = usePortfolio((s) => s.txs)
  const [days, setDays] = useState(30)
  const base = useMemo(() => closedTrades(txs), [txs])
  const [extra, setExtra] = useState<Record<string, Pick<Trade, 'mfe' | 'mae'>>>({})
  const id = (t: Trade) => `${t.symbol}:${t.closed}:${t.qty}`
  useEffect(() => {
    let alive = true
    const symbols = [...new Set(base.filter((t) => t.stop).map((t) => t.symbol))]
    Promise.all(symbols.map(async (s) => [s, await Snapshot.getCandles(s, '1d').catch(() => MarketRouter.getCandles(s, '1d')).catch(() => [])] as const)).then((all) => {
      if (!alive) return
      const k = new Map(all)
      setExtra(Object.fromEntries(base.map((t) => [id(t), excursion(t, k.get(t.symbol) ?? [])])))
    })
    return () => {
      alive = false
    }
  }, [base])
  const list = useMemo(() => base.map((t) => ({ ...t, ...extra[id(t)] })).filter((t) => !days || t.closed >= Date.now() - days * 86_400_000), [base, extra, days])
  const s = stats(list)
  const ex = list.filter((t) => t.mfe !== undefined)
  const avg = (f: (t: Trade) => number) => (ex.length ? ex.reduce((a, t) => a + f(t), 0) / ex.length : undefined)
  const cell = (label: string, value: string, cls = '') => <div className="p-2 rounded bg-line/40"><div className="text-mute text-[10px]">{label}</div><div className={`tabular-nums font-semibold ${cls}`}>{value}</div></div>
  return (
    <div className="p-2 space-y-2 text-xs">
      <EquityCurve />
      <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide">Kapanmış işlemler</h4>
      <div className="flex gap-1">{PERIODS.map(([l, d]) => <button key={l} className={`btn h-7 flex-1 justify-center border ${days === d ? 'border-acc text-acc' : 'border-line'}`} onClick={() => setDays(d)}>{l}</button>)}</div>
      {list.length === 0 ? <p className="text-mute p-2">Bu dönemde kapanmış işlem yok. Portföyden satış girdikçe rapor oluşur.</p> : (
        <>
          <div className="grid grid-cols-3 gap-1">
            {cell('Kapanan işlem', `${s.n} (${s.wins} kazanç)`)}
            {cell('Kazanma oranı', `%${fmt(s.winRate, 0)}`)}
            {cell('Toplam K/Z', signed(s.total), tone(s.total))}
            {cell('Beklenti (işlem başı)', signed(s.expectancy), tone(s.expectancy))}
            {cell('Kâr faktörü', pf(s.profitFactor), s.profitFactor >= 1 ? 'text-up' : 'text-down')}
            {cell('Ortalama R', s.avgR === undefined ? '—' : signed(s.avgR, 2), tone(s.avgR ?? 0))}
            {cell('Ort. kazanç', signed(s.avgWin), 'text-up')}
            {cell('Ort. zarar', signed(s.avgLoss), 'text-down')}
            {cell('Ort. süre', `${fmt(s.avgDays, 0)} gün`)}
            {cell('En iyi nokta (MFE)', avg((t) => t.mfe!) === undefined ? '—' : `${signed(avg((t) => t.mfe!)!, 2)}R`)}
            {cell('En kötü nokta (MAE)', avg((t) => t.mae!) === undefined ? '—' : `${signed(avg((t) => t.mae!)!, 2)}R`)}
            {cell('Uyarıya rağmen', `${list.filter((t) => t.overridden).length} işlem`)}
          </div>
          <section className="p-2 rounded border border-line space-y-1">
            <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide">Değerlendirme</h4>
            <ul className="list-disc pl-4 space-y-0.5">{coach(list).map((c) => <li key={c}>{c}</li>)}</ul>
          </section>
          <Breakdown title="Kuruluma göre" rows={groupBy(list, (t) => t.setup ?? '—')} />
          <Breakdown title="Çıkış nedenine göre" rows={groupBy(list, (t) => t.exitReason ?? '—')} />
          <Breakdown title="Kurallara uyum" rows={groupBy(list, (t) => (t.overridden ? 'Uyarıya rağmen' : 'Kurallara uygun'))} />
          <section>
            <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide py-1">İşlemler</h4>
            <ul className="divide-y divide-line/60">
              {[...list].reverse().map((t) => (
                <li key={id(t)} className="py-1 tabular-nums">
                  <div className="flex gap-2"><b>{displayName(t.symbol)}</b><span className="text-mute">{fmt(t.qty, 0)} × {fmt(t.entry)} → {fmt(t.exit)}</span><span className={`ml-auto ${tone(t.pnl)}`}>{signed(t.pnl)} ({signed(t.pct, 1)}%{t.r !== undefined ? ` · ${signed(t.r, 2)}R` : ''})</span></div>
                  <div className="text-[10px] text-mute">{new Date(t.closed).toLocaleDateString('tr-TR')} · {t.days} gün{t.setup ? ` · ${t.setup}` : ''}{t.exitReason ? ` · ${t.exitReason}` : ''}{t.mfe !== undefined ? ` · MFE ${signed(t.mfe, 1)}R / MAE ${signed(t.mae!, 1)}R` : ''}{t.overridden ? ' · uyarıya rağmen' : ''}</div>
                </li>
              ))}
            </ul>
          </section>
          <p className="text-[10px] text-mute">R: sonucun başlangıç riskine (maliyet − stop) oranı. MFE/MAE: işlem süresince günlük mumlardaki en iyi ve en kötü nokta. Tutarlar işlemin kendi para birimindedir.</p>
        </>
      )}
    </div>
  )
}
