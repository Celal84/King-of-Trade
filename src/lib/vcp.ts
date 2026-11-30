import type { Candle } from '../types'
import { scanRows } from '../adapters/ScannerAdapter'
import { Snapshot } from '../adapters/snapshot'
import { MarketRouter } from '../adapters/MarketRouter'

export interface VcpRow { code: string; price: number; pivot: number; toPivot: number; pulls: number[]; volRatio: number; perfY: number; score: number }
const COLS = ['close', 'SMA50', 'SMA150', 'SMA200', 'price_52_week_high', 'price_52_week_low', 'Perf.Y']
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : NaN)
const CANDIDATES = 30
const BASE = 120
const SWING = 0.04
const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / (v.length || 1)

/** Taban içindeki ardışık geri çekilmeleri (tepe → dip, %) ve son tepeyi (pivot) bulur. */
function pullbacks(k: Candle[]): { pulls: number[]; pivot: number } {
  let hi = k[0].high
  let lo = k[0].low
  let falling = false
  const pulls: number[] = []
  for (const c of k) {
    if (!falling) {
      if (c.high >= hi) [hi, lo] = [c.high, c.low]
      else if (c.low <= hi * (1 - SWING)) [falling, lo] = [true, c.low]
    } else if (c.low < lo) lo = c.low
    else if (c.high >= lo * (1 + SWING)) {
      pulls.push((1 - lo / hi) * 100)
      ;[falling, hi, lo] = [false, c.high, c.low]
    }
  }
  // Son geri çekilme henüz toparlanmadıysa o da sayılır; pivot her durumda son tepedir
  if (falling) pulls.push((1 - lo / hi) * 100)
  return { pulls, pivot: hi }
}

function analyse(code: string, k: Candle[], perfY: number): VcpRow | undefined {
  if (k.length < 220) return undefined
  const closes = k.map((c) => c.close)
  const sma = (n: number, end = closes.length) => avg(closes.slice(end - n, end))
  const price = closes[closes.length - 1]
  // Minervini trend şablonu: fiyat ve ortalamalar sıralı, 200 günlük ortalama yükseliyor
  if (!(price > sma(50) && sma(50) > sma(150) && sma(150) > sma(200) && sma(200) > sma(200, closes.length - 20))) return undefined
  const { pulls, pivot } = pullbacks(k.slice(-BASE))
  // Daralma: son 2–4 geri çekilme artmadan (küçük eşitliklere izin vererek) küçülmeli ve sonuncusu ilkinin en çok %70'i olmalı
  const tight = (v: number[]) => v.every((x, i) => i === 0 || x <= v[i - 1] * 1.05) && v[v.length - 1] <= v[0] * 0.7
  const recent = [4, 3, 2].map((n) => pulls.slice(-n)).find((v) => v.length >= 2 && tight(v)) ?? []
  const contracting = recent.length >= 2
  const last = recent[recent.length - 1] ?? Infinity
  const toPivot = (pivot / price - 1) * 100
  if (!contracting || last > 15 || toPivot > 10 || toPivot < -3) return undefined
  const vol = k.map((c) => c.volume)
  const volRatio = avg(vol.slice(-10)) / (avg(vol.slice(-50)) || 1)
  const score = Math.round(Math.min(100, 40 + (recent.length - 1) * 10 + Math.max(0, 15 - last) * 1.5 + Math.max(0, 1 - volRatio) * 20 + Math.max(0, 10 - Math.abs(toPivot))))
  return { code, price, pivot, toPivot, pulls: recent, volRatio, perfY, score }
}

/** VCP taraması: önce tarama kaynağıyla trend şablonuna uyan en güçlü hisseler seçilir, sonra günlük mumlarında
 *  daralan geri çekilmeler aranır. `onProgress` ile ilerleme bildirilir. */
export async function scanVcp(codes: string[], onProgress: (done: number, total: number) => void): Promise<VcpRow[]> {
  const rows = await scanRows('turkey', { symbols: { tickers: codes.map((c) => `BIST:${c}`) } }, COLS)
  const strong = Object.entries(rows).map(([s, d]) => ({ code: s.slice(5), c: num(d[0]), s50: num(d[1]), s150: num(d[2]), s200: num(d[3]), hi: num(d[4]), lo: num(d[5]), perf: num(d[6]) }))
    .filter((x) => x.c > x.s50 && x.s50 > x.s150 && x.s150 > x.s200 && x.c >= x.lo * 1.25 && x.c >= x.hi * 0.75)
    .sort((a, b) => b.perf - a.perf).slice(0, CANDIDATES)
  const out: VcpRow[] = []
  let done = 0
  // Günlük mumlar önce siteyle yayınlanan anlık görüntüden (Worker kotası harcamaz), yoksa canlı kaynaktan alınır
  await Promise.all(strong.map(async (x) => {
    const symbol = `${x.code}.IS`
    const k = await Snapshot.getCandles(symbol, '1d').catch(() => MarketRouter.getCandles(symbol, '1d')).catch(() => [] as Candle[])
    const row = analyse(x.code, k, x.perf)
    if (row) out.push(row)
    onProgress(++done, strong.length)
  }))
  return out.sort((a, b) => b.score - a.score)
}
