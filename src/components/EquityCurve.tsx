import { useEffect, useMemo, useState } from 'react'
import { usePortfolio } from '../store/portfolio'
import { displayName } from '../data/symbols'
import { drawdown, loadCurve, type Curve } from '../lib/equity'
import { fmt } from '../lib/candles'

const SPANS: [string, number][] = [['1 ay', 30], ['3 ay', 90], ['1 yıl', 365], ['Tümü', 0]]
const LINES = [['port', 'Portföyüm', '#2962ff', ''], ['bench', 'BIST 100', '#ff9800', '5 3'], ['usd', 'Portföyüm ($)', '#26a69a', '2 3']] as const
const [W, H, PAD] = [320, 130, 6]
const signed = (v: number) => `${v >= 0 ? '+' : ''}${fmt(v, 1)}%`

/** Portföyün zaman ağırlıklı getiri grafiği: BIST 100 ve dolar bazıyla karşılaştırmalı. */
export default function EquityCurve() {
  const { txs, divs } = usePortfolio()
  const [data, setData] = useState<Curve | null>(null)
  const [err, setErr] = useState(false)
  const [span, setSpan] = useState(0)
  const [at, setAt] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    setErr(false)
    if (txs.length) loadCurve(txs, divs).then((c) => alive && setData(c), () => alive && setErr(true))
    return () => {
      alive = false
    }
  }, [txs, divs])
  const pts = useMemo(() => {
    const all = data?.points ?? []
    const from = span ? all.findIndex((p) => p.at >= Date.now() - span * 86_400_000) : 0
    const cut = from < 0 ? [] : all.slice(Math.max(0, from))
    const b = cut[0]
    // "Tümü"de ilk günün kendi getirisi de görünür
    return b && from > 0 ? cut.map((p) => ({ at: p.at, port: p.port / b.port, bench: p.bench / b.bench, usd: p.usd / b.usd })) : cut
  }, [data, span])
  if (!txs.length) return null
  if (err) return <p className="text-mute">Getiri grafiği için fiyat geçmişi alınamadı.</p>
  if (!data) return <p className="text-mute p-2">Getiri grafiği hesaplanıyor…</p>
  if (pts.length < 2) return <p className="text-mute p-2">Getiri grafiği en az iki işlem günü sonra oluşur.</p>
  const vals = pts.flatMap((p) => [p.port, p.bench, p.usd, 1])
  const [lo, hi] = [Math.min(...vals), Math.max(...vals)]
  const x = (i: number) => (i / (pts.length - 1)) * W
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo || 1)) * (H - 2 * PAD)
  const i = Math.min(at ?? pts.length - 1, pts.length - 1)
  const cur = pts[i]
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setAt(Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (pts.length - 1)))
  }
  return (
    <section className="rounded border border-line p-2 space-y-1" aria-label="Portföy getirisi">
      <div className="flex justify-between"><b>Portföy getirisi</b><span className="text-mute">{new Date(cur.at).toLocaleDateString('tr-TR')}</span></div>
      <div className="flex flex-wrap gap-x-3 tabular-nums">
        {LINES.map(([k, l, c, dash]) => <span key={k} className="flex items-center gap-1"><svg width="14" height="4"><line x1="0" x2="14" y1="2" y2="2" stroke={c} strokeWidth="2" strokeDasharray={dash} /></svg>{l} <b>{signed((cur[k] - 1) * 100)}</b></span>)}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" style={{ touchAction: 'pan-y' }} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setAt(null)}>
        <line x1="0" x2={W} y1={y(1)} y2={y(1)} stroke="#434651" strokeWidth="0.5" />
        {[...LINES].reverse().map(([k, , c, dash]) => <polyline key={k} fill="none" stroke={c} strokeWidth={k === 'port' ? 1.8 : 1.2} strokeDasharray={dash} points={pts.map((p, n) => `${x(n).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ')} />)}
        {at !== null && <line x1={x(i)} x2={x(i)} y1="0" y2={H} stroke="#787b86" strokeWidth="0.5" />}
      </svg>
      <div className="flex gap-1">{SPANS.map(([l, d]) => <button key={l} className={`btn h-6 flex-1 justify-center border ${span === d ? 'border-acc text-acc' : 'border-line'}`} onClick={() => (setSpan(d), setAt(null))}>{l}</button>)}</div>
      <p className="text-mute text-[10px]">Endeksten fark {signed((pts[pts.length - 1].port - pts[pts.length - 1].bench) * 100)} · En derin düşüş {signed(drawdown(pts.map((p) => p.port)))}. Para giriş ve çıkışları ile nakit getiriye katılmaz; işlenen temettüler katılır.{data.missing.length > 0 && ` Fiyat geçmişi alınamayan: ${data.missing.map(displayName).join(', ')} (alış fiyatıyla sayıldı).`}</p>
    </section>
  )
}
