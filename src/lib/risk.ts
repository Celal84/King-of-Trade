import type { Candle } from '../types'
import type { Tx } from '../store/portfolio'

/** Wilder ATR'nin son değeri. */
export function atr(candles: Candle[], n = 14): number | undefined {
  if (candles.length <= n) return undefined
  let prev = 0
  for (let i = 1; i < candles.length; i++) {
    const [k, p] = [candles[i], candles[i - 1]]
    const tr = Math.max(k.high - k.low, Math.abs(k.high - p.close), Math.abs(k.low - p.close))
    prev = i <= n ? prev + tr / n : (prev * (n - 1) + tr) / n
  }
  return prev
}

export interface Plan { shares: number; cost: number; risk: number; perShare: number; share: number; targets: number[]; note?: string }
export interface PlanInput { equity: number; riskPct: number; entry: number; stop: number; maxSharePct: number; lot?: number }

/** Sabit riskli pozisyon büyüklüğü: (sermaye × risk %) / (giriş − stop); tek pozisyon payı üst sınırıyla kırpılır. */
export function plan({ equity, riskPct, entry, stop, maxSharePct, lot = 1 }: PlanInput): Plan | undefined {
  const perShare = entry - stop
  if (!(equity > 0) || !(riskPct > 0) || !(entry > 0) || !(perShare > 0)) return undefined
  const byRisk = (equity * riskPct) / 100 / perShare
  const byCap = (equity * maxSharePct) / 100 / entry
  const shares = Math.floor(Math.min(byRisk, byCap) / lot) * lot
  return {
    shares, cost: shares * entry, risk: shares * perShare, perShare, share: equity ? ((shares * entry) / equity) * 100 : 0,
    targets: [1, 2, 3].map((r) => entry + r * perShare), note: byCap < byRisk ? 'Tek pozisyon payı sınırı nedeniyle küçültüldü' : undefined,
  }
}

/** Kelly oranı (%): kazanma olasılığı ve ortalama kazanç/kayıp oranından; uygulamada yarısı önerilir. */
export const kelly = (winPct: number, ratio: number) => (ratio > 0 ? Math.max(0, (winPct / 100 - (1 - winPct / 100) / ratio) * 100) : 0)

export interface BreakerLimits { week: number; month: number; streak: number }
export interface Breaker { week: number; month: number; streak: number; tripped: string[] }
const DAY = 86_400_000

/** Düşüş devre kesici: son 7/30 gündeki gerçekleşen kâr-zararın sermayeye oranı ve art arda zararlı satış sayısı. */
export function breaker(txs: Tx[], equity: number, limits: BreakerLimits, now = Date.now()): Breaker {
  const avg = new Map<string, { qty: number; cost: number }>()
  const sells: { at: number; pnl: number }[] = []
  for (const t of [...txs].sort((a, b) => a.date - b.date)) {
    const p = avg.get(t.symbol) ?? { qty: 0, cost: 0 }
    if (t.side === 'buy') [p.qty, p.cost] = [p.qty + t.qty, p.cost + t.qty * t.price]
    else if (p.qty > 0) {
      const q = Math.min(t.qty, p.qty)
      const unit = p.cost / p.qty
      sells.push({ at: t.date, pnl: (t.price - unit) * q })
      ;[p.qty, p.cost] = [p.qty - q, p.cost - unit * q]
    }
    avg.set(t.symbol, p)
  }
  const pct = (days: number) => (equity > 0 ? (sells.filter((s) => s.at >= now - days * DAY).reduce((a, s) => a + s.pnl, 0) / equity) * 100 : 0)
  let streak = 0
  for (let i = sells.length - 1; i >= 0 && sells[i].pnl < 0; i--) streak++
  const [week, month] = [pct(7), pct(30)]
  const tripped = [
    ...(week <= -limits.week ? [`Haftalık kayıp %${limits.week} sınırını aştı`] : []),
    ...(month <= -limits.month ? [`Aylık kayıp %${limits.month} sınırını aştı`] : []),
    ...(limits.streak > 0 && streak >= limits.streak ? [`Art arda ${streak} zararlı satış`] : []),
  ]
  return { week, month, streak, tripped }
}
