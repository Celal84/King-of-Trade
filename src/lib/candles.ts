import type { Candle } from '../types'

export function heikinAshi(list: Candle[]): Candle[] {
  const out: Candle[] = []
  list.forEach((c, i) => {
    const close = (c.open + c.high + c.low + c.close) / 4
    const open = i === 0 ? (c.open + c.close) / 2 : (out[i - 1].open + out[i - 1].close) / 2
    out.push({ ...c, open, close, high: Math.max(c.high, open, close), low: Math.min(c.low, open, close) })
  })
  return out
}

export type Bucket = (timestamp: number) => number
export const bucket = (ms: number, offset = 0): Bucket => (t) => Math.floor((t - offset) / ms) * ms + offset
export const monthBucket: Bucket = (t) => {
  const d = new Date(t)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
}

export function aggregate(list: Candle[], by: Bucket): Candle[] {
  const out: Candle[] = []
  for (const c of list) {
    const t = by(c.timestamp)
    const last = out[out.length - 1]
    if (last && last.timestamp === t) {
      last.high = Math.max(last.high, c.high)
      last.low = Math.min(last.low, c.low)
      last.close = c.close
      last.volume += c.volume
    } else out.push({ ...c, timestamp: t })
  }
  return out
}

/** BIST gün içi verisinde kapanış seansından gelen hacimsiz, tek fiyatlı boş mumları ayıklar. */
export const dropEmpty = (symbol: string, interval: string, list: Candle[]): Candle[] =>
  symbol.endsWith('.IS') && interval.endsWith('m')
    ? list.filter((c) => c.volume > 0 || c.high !== c.low || c.open !== c.close)
    : list

/** Anlık görüntüden gelen (gecikmeli, daha kısa geçmişli) listeler; canlı veri gelince değiştirilir ve cihaza kaydedilmez. */
const delayed = new WeakSet<Candle[]>()
export const markDelayed = (l: Candle[], on = true) => (on && delayed.add(l), l)
export const isDelayed = (l: Candle[]) => delayed.has(l)

const STEP: Record<string, number> = { '1m': 60_000, '5m': 300_000, '15m': 900_000, '30m': 1_800_000, '60m': 3_600_000, '1wk': 604_800_000 }
/** Kaynak, oluşmakta olan mumu dönem başıyla değil o anki saatle damgalayabilir: aynı döneme düşüyorsa önceki mumla birleşir,
 *  değilse dönem başına yuvarlanır. Yoksa her yoklamada grafiğe yeni bir sahte mum eklenir. */
export function alignTip(list: Candle[], interval: string, shift = 3 * 3_600_000): Candle[] {
  const [p, l] = [list[list.length - 2], list[list.length - 1]]
  if (!p || !l) return list
  const month = (t: number) => new Date(t + shift).toISOString().slice(0, 7)
  const step = STEP[interval]
  const d = l.timestamp - p.timestamp
  const day = (t: number) => new Date(t + shift).toISOString().slice(0, 10)
  if (interval === '1mo' ? month(p.timestamp) === month(l.timestamp) : interval === '1d' ? day(p.timestamp) === day(l.timestamp) : step && d < step * 0.9)
    return [...list.slice(0, -2), { timestamp: p.timestamp, open: p.open, high: Math.max(p.high, l.high), low: Math.min(p.low, l.low), close: l.close, volume: Math.max(p.volume ?? 0, l.volume ?? 0) }]
  // Dakikalık dilimlerde dönem başı, önceki muma göre hesaplanır (BIST saatlikleri :30'da başlar)
  if (step && interval !== '1wk' && d % step) return [...list.slice(0, -1), { ...l, timestamp: p.timestamp + Math.floor(d / step) * step }]
  return list
}

export function mergeCandle(list: Candle[], c: Candle): Candle[] {
  const last = list[list.length - 1]
  if (!last || c.timestamp > last.timestamp) return [...list, c]
  if (c.timestamp === last.timestamp) return [...list.slice(0, -1), c]
  return list
}

/** Yoklamadan gelen son mumları listeye ekler. Arada boşluk kalıyorsa (uygulama uzun süre arka planda kalmışsa) `undefined`:
 *  liste baştan yüklenmelidir. Kuyruğun ilk mumu eksik dönem olabilir, kullanılmaz. */
export function mergeTail(list: Candle[], tail: Candle[]): { list: Candle[]; fresh: Candle[] } | undefined {
  const last = list[list.length - 1]
  const t = tail.length > 1 ? tail.slice(1) : tail
  if (!last || !t.length || t[t.length - 1].timestamp < last.timestamp) return { list, fresh: [] }
  const at = t.findIndex((c) => c.timestamp === last.timestamp)
  if (at < 0 && tail[0].timestamp !== last.timestamp) return undefined
  const fresh = at < 0 ? t : t.slice(at)
  return { list: at < 0 ? [...list, ...fresh] : [...list.slice(0, -1), ...fresh], fresh }
}

export function rsi(closes: number[], period = 14): number | undefined {
  if (closes.length <= period) return undefined
  let gain = 0
  let loss = 0
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1]
    if (d > 0) gain += d
    else loss -= d
  }
  gain /= period
  loss /= period
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1]
    gain = (gain * (period - 1) + Math.max(d, 0)) / period
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period
  }
  return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss)
}

export const fmt = (v: number | undefined, d?: number) => {
  if (v === undefined || !isFinite(v)) return '—'
  if (Math.abs(v) < 1e-9) v = 0
  const digits = d ?? (Math.abs(v) >= 1000 ? 2 : Math.abs(v) >= 1 ? 2 : 6)
  return v.toLocaleString('tr-TR', { minimumFractionDigits: digits, maximumFractionDigits: digits })
}

export const fmtBig = (v: number | undefined) => {
  if (v === undefined) return '—'
  const units: [number, string][] = [[1e12, 'T'], [1e9, 'Mr'], [1e6, 'Mn'], [1e3, 'B']]
  const u = units.find(([n]) => Math.abs(v) >= n)
  return u ? `${fmt(v / u[0], 2)} ${u[1]}` : fmt(v, 2)
}
