import { useEffect, useState } from 'react'
import { MarketRouter } from '../adapters/MarketRouter'
import { getPosture, type Posture as P } from '../lib/posture'
import { fmt } from '../lib/candles'

const tone = (v: number) => (v >= 0 ? 'text-up' : 'text-down')
const signed = (v: number, d = 1) => (isFinite(v) ? `${v >= 0 ? '+' : ''}${fmt(v, d)}%` : '—')
const H = ({ children }: { children: string }) => <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">{children}</h4>

/** Piyasa duruşu: önerilen hisse oranı, tepe riski, sektör rotasyonu, temalar ve makro göstergeler. */
export default function Posture() {
  const [p, setP] = useState<P | null | undefined>(null)
  useEffect(() => {
    let alive = true
    MarketRouter.getCandles('XU100.IS', '1d').catch(() => []).then(getPosture).then((x) => alive && setP(x), () => alive && setP(undefined))
    return () => {
      alive = false
    }
  }, [])
  if (p === null) return <p className="p-2 text-xs text-mute">Piyasa duruşu hesaplanıyor…</p>
  if (!p) return <p className="p-2 text-xs text-down">Piyasa duruşu hesaplanamadı.</p>
  const color = p.composite >= 55 ? 'border-up text-up' : p.composite >= 40 ? 'border-yellow-400 text-yellow-400' : 'border-down text-down'
  return (
    <div className="p-2 space-y-3 text-xs">
      <section className={`p-2 rounded border ${color}`} aria-label="Piyasa duruşu">
        <div className="flex items-baseline gap-2"><b className="text-base">{p.stance}</b><span className="ml-auto tabular-nums">Hisse oranı %{p.ceiling[0]}–{p.ceiling[1]}</span></div>
        <p className="text-txt mt-0.5">{p.advice}</p>
        <p className="text-mute text-[11px] mt-0.5">Bileşik puan {p.composite}/100 · yükseliş trendindeki hisseler %{fmt(p.uptrend, 0)} ({p.n} hisse) · tepe riski {p.top.score}/100 · makro: {p.macro.label}</p>
      </section>
      <section>
        <H>Öne çıkan ve zayıf temalar</H>
        <p><span className="text-up">Güçlü:</span> {p.themes.hot.map((s) => `${s.name} (${signed(s.month)})`).join(', ')}</p>
        <p><span className="text-down">Zayıf:</span> {p.themes.cold.map((s) => `${s.name} (${signed(s.month)})`).join(', ')}</p>
      </section>
      <section>
        <H>{`Tepe riski · ${p.top.score}/100 · ${p.top.label}`}</H>
        <dl className="divide-y divide-line">
          {p.top.parts.map((x) => <div key={x.name} className="flex py-1"><dt className="flex-1 text-mute">{x.name}</dt><dd className="text-right tabular-nums">{x.value}</dd><dd className="w-12 text-right tabular-nums text-mute">{fmt(x.points, 0)}/{x.max}</dd></div>)}
        </dl>
      </section>
      <section>
        <H>{`Makro görünüm · ${p.macro.label}`}</H>
        <dl className="divide-y divide-line">
          {p.macro.signals.map((s) => <div key={s.name} className="py-1"><div className="flex"><dt className="flex-1">{s.name}</dt><dd className={`tabular-nums ${s.good ? 'text-up' : 'text-down'}`}>{s.value}</dd></div><p className="text-[10px] text-mute">{s.note}</p></div>)}
        </dl>
      </section>
      <section>
        <H>Sektör rotasyonu</H>
        <table className="w-full tabular-nums">
          <thead className="text-mute text-[10px]"><tr><th className="text-left font-normal">Sektör</th><th className="text-right font-normal">Trendde</th><th className="text-right font-normal">1 hf</th><th className="text-right font-normal">1 ay</th><th className="text-right font-normal">3 ay</th><th className="text-right font-normal">Yön</th></tr></thead>
          <tbody>{p.sectors.map((s) => (
            <tr key={s.code} className="border-t border-line/60">
              <td className="py-1 truncate max-w-[92px]">{s.name} <span className="text-[10px] text-mute">({s.n})</span></td>
              <td className="text-right">%{fmt(s.uptrend, 0)}</td><td className={`text-right ${tone(s.week)}`}>{signed(s.week)}</td><td className={`text-right ${tone(s.month)}`}>{signed(s.month)}</td><td className={`text-right ${tone(s.quarter)}`}>{signed(s.quarter)}</td>
              <td className={`text-right ${s.shift >= 3 ? 'text-up' : s.shift <= -3 ? 'text-down' : 'text-mute'}`}>{s.shift >= 3 ? '▲' : s.shift <= -3 ? '▼' : '—'}</td>
            </tr>
          ))}</tbody>
        </table>
      </section>
      <p className="text-[10px] text-mute">Trendde: fiyatı 50 günlük, 50 günlüğü 200 günlük ortalamanın üstünde olan hisselerin payı. Yön: sektörün haftalık sırası aylık sırasına göre en az üç basamak iyileştiyse ▲ (güçleniyor), kötüleştiyse ▼ (zayıflıyor). Getiriler sektördeki hisselerin ortancasıdır. Bilgi amaçlıdır, yatırım tavsiyesi değildir.</p>
    </div>
  )
}
