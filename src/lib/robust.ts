import type { Candle } from '../types'
import { runBacktest, type Operand, type Result, type Rule, type Strategy } from './backtest'

export interface RobustPart { name: string; value: string; points: number; max: number; note: string }
export interface Edge { beta: number; alpha: number; t: number; bars: number }
export interface Robust { score: number; verdict: string; parts: RobustPart[]; edge?: Edge }
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const pc = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(1).replace('.', ',')}%`
const tunable = (o: Operand) => o.type === 'ema' || o.type === 'sma' || o.type === 'rsi' || o.type === 'const'

/** Kurallardaki her sayısal parametreyi tek tek ±%10 ve ±%20 oynatarak strateji çeşitlemeleri üretir. */
function variants(s: Strategy): Strategy[] {
  const out: Strategy[] = []
  const rules: ['entry' | 'exit', Rule][] = [['entry', s.entry], ...(s.exit ? [['exit', s.exit] as ['exit', Rule]] : [])]
  for (const [which, rule] of rules) for (const side of ['a', 'b'] as const) {
    const o = rule[side]
    if (!tunable(o)) continue
    for (const f of [0.8, 0.9, 1.1, 1.2]) {
      const n = o.type === 'const' ? +(o.n * f).toFixed(4) : Math.max(2, Math.round(o.n * f))
      if (n !== o.n) out.push({ ...s, [which]: { ...rule, [side]: { ...o, n } } })
    }
  }
  return out
}

/** Getirileri endeks getirisine göre ayrıştırır (en küçük kareler): beta, dönem toplamı alfa (%) ve alfanın t değeri. */
function residual(candles: Candle[], r: Result, bench: Candle[]): Edge | undefined {
  const b = new Map(bench.map((c, i) => [c.timestamp, i > 0 ? c.close / bench[i - 1].close - 1 : NaN]))
  const inPos = (t: number) => r.trades.some((x) => t > x.inAt && t <= x.outAt)
  const xs: number[] = []
  const ys: number[] = []
  for (let i = 1; i < candles.length; i++) {
    const x = b.get(candles[i].timestamp)
    if (x === undefined || !isFinite(x)) continue
    xs.push(x)
    ys.push(inPos(candles[i].timestamp) ? candles[i].close / candles[i - 1].close - 1 : 0)
  }
  const n = xs.length
  if (n < 40) return undefined
  const mean = (v: number[]) => v.reduce((a, c) => a + c, 0) / v.length
  const [mx, my] = [mean(xs), mean(ys)]
  const sxx = xs.reduce((a, x) => a + (x - mx) ** 2, 0)
  if (!(sxx > 0)) return undefined
  const beta = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0) / sxx
  const alpha = my - beta * mx
  const sse = ys.reduce((a, y, i) => a + (y - alpha - beta * xs[i]) ** 2, 0)
  const se = Math.sqrt((sse / (n - 2)) * (1 / n + mx ** 2 / sxx))
  return { beta, alpha: alpha * n * 100, t: se > 0 ? alpha / se : 0, bars: n }
}

/** Strateji sağlamlık testi: parametre duyarlılığı, maliyet stresi, dönemlere bölme, örnek sayısı ve risk/getiri dengesinden 0–100 puan. */
export function robustness(candles: Candle[], s: Strategy, bench?: Candle[]): Robust {
  const base = runBacktest(candles, s)
  const vs = variants(s).map((v) => runBacktest(candles, v).total)
  const stable = vs.length ? vs.filter((t) => t > 0 && (base.total <= 0 || t >= base.total * 0.5)).length / vs.length : 0
  const spread = vs.length ? `${pc(Math.min(...vs))} … ${pc(Math.max(...vs))}` : '—'
  const stress = [runBacktest(candles, { ...s, fee: s.fee * 2 + 0.1 }).total, runBacktest(candles, { ...s, fee: s.fee * 3 + 0.3 }).total]
  const [t0, t1] = [candles[0].timestamp, candles[candles.length - 1].timestamp]
  const third = (t1 - t0) / 3
  const segs = [0, 1, 2].map((i) => base.trades.filter((t) => t.inAt >= t0 + i * third && (i === 2 || t.inAt < t0 + (i + 1) * third)).reduce((a, t) => a * (1 + t.pnl / 100), 1) - 1)
  const good = segs.filter((x) => x > 0).length
  const n = base.trades.length
  const ratio = base.maxDrawdown > 0 ? base.total / base.maxDrawdown : base.total > 0 ? 3 : 0
  const parts: RobustPart[] = [
    { name: 'Parametre duyarlılığı', value: vs.length ? `${Math.round(stable * 100)}% dayanıklı (${spread})` : 'Ayarlanacak parametre yok', points: (vs.length ? stable : 0.5) * 30, max: 30, note: 'Periyotlar ±%10–20 oynatıldığında sonuç bozulmuyorsa strateji tesadüfe dayanmıyordur.' },
    { name: 'Maliyet stresi', value: `2× komisyon ${pc(stress[0])} · 3× + kayma ${pc(stress[1])}`, points: (stress[0] > 0 ? 8 : 0) + (stress[1] > 0 ? 7 : 0), max: 15, note: 'Gerçek işlemde komisyon ve fiyat kayması testtekinden yüksek olur.' },
    { name: 'Dönemlere bölme', value: `${good}/3 dönem kârlı (${segs.map((x) => pc(x * 100)).join(' · ')})`, points: (good / 3) * 25, max: 25, note: 'Kâr tek bir döneme yığılmışsa strateji o dönemin koşullarına bağlıdır.' },
    { name: 'İşlem sayısı', value: `${n} işlem`, points: clamp(n / 30) * 15, max: 15, note: '30 işlemin altındaki sonuçlar istatistiksel olarak zayıftır.' },
    { name: 'Getiri / azami düşüş', value: ratio.toFixed(2).replace('.', ','), points: clamp(ratio / 3) * 15, max: 15, note: 'Kazanılan getirinin katlanılan en büyük düşüşe oranı.' },
  ]
  const score = base.total <= 0 ? Math.min(25, Math.round(parts.reduce((a, p) => a + p.points, 0))) : Math.round(parts.reduce((a, p) => a + p.points, 0))
  const verdict = base.total <= 0 ? 'Zarar ediyor: bu haliyle kullanılmamalı' : score >= 75 ? 'Sağlam görünüyor' : score >= 55 ? 'Umut verici, daha fazla veriyle doğrulanmalı' : score >= 35 ? 'Zayıf: sonuç koşullara fazla bağlı' : 'Güvenilmez: aşırı uyum olasılığı yüksek'
  return { score, verdict, parts, edge: bench ? residual(candles, base, bench) : undefined }
}
