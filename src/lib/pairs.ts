import type { Candle } from '../types'
import { Snapshot } from '../adapters/snapshot'
import { MarketRouter } from '../adapters/MarketRouter'

export interface PairRow { a: string; b: string; corr: number; z: number; beta: number; halfLife?: number }
const LOOK = 120
const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length
const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))) }
function corr(x: number[], y: number[]) {
  const [mx, my] = [mean(x), mean(y)]
  const [sx, sy] = [sd(x), sd(y)]
  return sx && sy ? mean(x.map((v, i) => (v - mx) * (y[i] - my))) / (sx * sy) : 0
}

/** Aynı sektördeki hisse çiftleri: günlük getirileri yüksek ilişkili olup fiyat makası (log fiyat farkı) ortalamasından sapmış olanlar.
 *  z > 0: A, B'ye göre pahalı. Yarı ömür: makasın ortalamaya dönme hızının kaba tahmini (gün). */
export async function scanPairs(symbols: string[], onProgress: (d: number, t: number) => void): Promise<PairRow[]> {
  let done = 0
  const data = new Map<string, Map<string, number>>()
  await Promise.all(symbols.map(async (s) => {
    const k = await Snapshot.getCandles(s, '1d').catch(() => MarketRouter.getCandles(s, '1d')).catch(() => [] as Candle[])
    if (k.length >= LOOK) data.set(s, new Map(k.slice(-LOOK - 1).map((c) => [new Date(c.timestamp).toISOString().slice(0, 10), Math.log(c.close)])))
    onProgress(++done, symbols.length)
  }))
  const names = [...data.keys()]
  const out: PairRow[] = []
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const [ma, mb] = [data.get(names[i])!, data.get(names[j])!]
    const days = [...ma.keys()].filter((d) => mb.has(d))
    if (days.length < LOOK * 0.9) continue
    const [la, lb] = [days.map((d) => ma.get(d)!), days.map((d) => mb.get(d)!)]
    const ret = (v: number[]) => v.slice(1).map((x, k) => x - v[k])
    const c = corr(ret(la), ret(lb))
    if (c < 0.7) continue
    const [mA, mB] = [mean(la), mean(lb)]
    const beta = la.reduce((s, x, k) => s + (x - mA) * (lb[k] - mB), 0) / (lb.reduce((s, x) => s + (x - mB) ** 2, 0) || 1)
    const spread = la.map((x, k) => x - beta * lb[k])
    const s = sd(spread)
    if (!s) continue
    const z = (spread[spread.length - 1] - mean(spread)) / s
    // Makas değişiminin önceki makasa regresyonu: eğim negatifse ortalamaya dönüş vardır
    const [prev, diff] = [spread.slice(0, -1), ret(spread)]
    const mp = mean(prev)
    const phi = prev.reduce((a, x, k) => a + (x - mp) * (diff[k] - mean(diff)), 0) / (prev.reduce((a, x) => a + (x - mp) ** 2, 0) || 1)
    const halfLife = phi < 0 && phi > -1 ? -Math.log(2) / Math.log(1 + phi) : undefined
    if (Math.abs(z) >= 1.5) out.push({ a: names[i], b: names[j], corr: c, z, beta, halfLife })
  }
  return out.sort((x, y) => Math.abs(y.z) - Math.abs(x.z)).slice(0, 40)
}
