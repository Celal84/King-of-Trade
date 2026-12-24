import type { Candle } from '../types'
import { getSymbol } from '../data/symbols'
import { MarketRouter } from '../adapters/MarketRouter'
import type { Dividend, Tx } from '../store/portfolio'

const TR = 3 * 3_600_000
const dayOf = (t: number) => Math.floor((t + TR) / 86_400_000)
export interface CurvePoint { at: number; port: number; bench: number; usd: number }
export interface Curve { points: CurvePoint[]; missing: string[] }

/** Zaman ağırlıklı getiri: para giriş/çıkışları getiriyi şişirmez. Endeksler 1'den başlar; `usd` portföyün dolar bazındaki getirisidir.
 *  Mum verisi bölünmelere göre geriye düzeltilmiş gelir; bu yüzden bedelsizden önceki adetler de aynı oranla çarpılır. */
export function curve(txs: Tx[], divs: Dividend[], candles: Record<string, Candle[]>, bench: Candle[], fx: Candle[]): CurvePoint[] {
  const sorted = [...txs].sort((a, b) => a.date - b.date)
  if (!sorted.length) return []
  const first = dayOf(sorted[0].date)
  const days = bench.filter((k) => dayOf(k.timestamp) >= first)
  if (!days.length) return []
  // Bedelsiz çarpanları
  const held = new Map<string, number>()
  const splits: { symbol: string; day: number; f: number }[] = []
  for (const t of sorted) {
    const q = held.get(t.symbol) ?? 0
    if (t.side === 'buy' && t.price === 0 && q > 0) splits.push({ symbol: t.symbol, day: dayOf(t.date), f: 1 + t.qty / q })
    held.set(t.symbol, t.side === 'buy' ? q + t.qty : Math.max(0, q - t.qty))
  }
  const factor = (s: string, day: number) => splits.reduce((a, x) => (x.symbol === s && x.day > day ? a * x.f : a), 1)
  const reader = (list: Candle[]) => {
    let i = -1
    return (day: number) => {
      while (i + 1 < list.length && dayOf(list[i + 1].timestamp) <= day) i++
      return i >= 0 ? list[i].close : undefined
    }
  }
  const price = new Map(Object.entries(candles).map(([s, l]) => [s, reader(l)]))
  const rate = reader(fx)
  const qty = new Map<string, number>()
  const lastPrice = new Map<string, number>()
  const out: CurvePoint[] = []
  let [n, d, prev, port] = [0, 0, 0, 1]
  const paid = [...divs].sort((a, b) => a.date - b.date)
  let usd0: number | undefined
  days.forEach((k, i) => {
    const day = dayOf(k.timestamp)
    const usd = rate(day)
    const conv = (s: string) => (getSymbol(s).currency === 'TRY' ? 1 : usd ?? 0)
    let [inflow, outflow] = [0, 0]
    // Son güne kadar gelmemiş işlemler (ör. bugün, mum henüz yok) son güne yazılır
    const due = (t: number) => dayOf(t) <= day || i === days.length - 1
    for (; n < sorted.length && due(sorted[n].date); n++) {
      const t = sorted[n]
      const q = qty.get(t.symbol) ?? 0
      if (t.side === 'buy') {
        inflow += t.qty * t.price * conv(t.symbol)
        qty.set(t.symbol, q + t.qty)
      } else {
        const sold = Math.min(q, t.qty)
        outflow += sold * t.price * conv(t.symbol)
        qty.set(t.symbol, q - sold)
      }
      if (t.price > 0) lastPrice.set(t.symbol, t.price)
    }
    for (; d < paid.length && due(paid[d].date); d++) outflow += paid[d].net
    let value = 0
    for (const [s, q] of qty) {
      if (q <= 1e-9) continue
      const p = price.get(s)?.(day)
      value += p === undefined ? q * (lastPrice.get(s) ?? 0) * conv(s) : q * factor(s, day) * p * conv(s)
    }
    if (prev + inflow > 0) port *= (value + outflow) / (prev + inflow)
    prev = value
    usd0 ??= usd
    out.push({ at: k.timestamp, port, bench: k.close / days[0].close, usd: usd && usd0 ? (port * usd0) / usd : port })
  })
  return out
}

export async function loadCurve(txs: Tx[], divs: Dividend[]): Promise<Curve> {
  const symbols = [...new Set(txs.map((t) => t.symbol))]
  const get = (s: string) => MarketRouter.getCandles(s, '1d').catch(() => [] as Candle[])
  const candles: Record<string, Candle[]> = {}
  const [bench, fx] = await Promise.all([get('XU100.IS'), get('USDTRY=X')])
  // Worker'ı yormamak için dörderli
  for (let i = 0; i < symbols.length; i += 4) await Promise.all(symbols.slice(i, i + 4).map(async (s) => (candles[s] = await get(s))))
  return { points: curve(txs, divs, candles, bench, fx), missing: symbols.filter((s) => !candles[s].length) }
}

export const drawdown = (v: number[]) => {
  let [top, worst] = [-Infinity, 0]
  for (const x of v) {
    top = Math.max(top, x)
    worst = Math.min(worst, x / top - 1)
  }
  return worst * 100
}
