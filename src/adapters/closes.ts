import type { Candle, Timeframe } from '../types'
import { aggregate, bucket, monthBucket } from '../lib/candles'
import { cached, getJson, workerUrl } from './http'
import { scanRows } from './ScannerAdapter'

// Yahoo'da bulunmayan BIST sembolleri (ör. Darphane Altın Sertifikası): geçmiş İş Yatırım'ın günlük kapanışlarından,
// bugünün mumu ise tarama kaynağından (gerçek açılış/yüksek/düşük/kapanış) gelir.
const ALIAS: Record<string, string> = { ALTIN: 'ALTINS1' }
const DAY = 86_400_000
const DAILY: Partial<Record<Timeframe, ((t: number) => number) | null>> = { '1d': null, '1w': bucket(7 * DAY, 4 * DAY), '1M': monthBucket }

/** Geçmişi yalnızca kapanış fiyatlarından kurulan semboller (grafik başlığında belirtilir). */
export const closeOnly = new Set<string>()
export class NoCandles extends Error {}

/** İstanbul tarihine göre günün işlem saati (07:00 UTC). */
const dayStamp = (ms: number) => Math.floor((ms + 3 * 3_600_000) / DAY) * DAY + 7 * 3_600_000

const history = (code: string) =>
  cached(`hist:${code}`, 10 * 60_000, async () => {
    const j = (await getJson(`${workerUrl()}/hist?code=${ALIAS[code] ?? code}`, 20_000)) as { data?: [number, number | null][] }
    return (j.data ?? []).flatMap(([t, c]) => (c != null && c > 0 ? [[dayStamp(t), c] as const] : []))
  })

const today = (code: string): Promise<Candle | undefined> =>
  cached(`today:${code}`, 10_000, async () => {
    const d = (await scanRows('turkey', { symbols: { tickers: [`BIST:${code}`] } }, ['open', 'high', 'low', 'close', 'volume', 'time']))[`BIST:${code}`]
    const [open, high, low, close, volume, time] = (d ?? []).map(Number)
    return close > 0 && time > 0 ? { timestamp: dayStamp(time * 1000), open, high, low, close, volume: volume || 0 } : undefined
  })

export async function closeCandles(symbol: string, tf: Timeframe): Promise<Candle[]> {
  const code = symbol.replace(/\.IS$/, '')
  const [past, last] = await Promise.all([history(code).catch(() => []), today(code).catch(() => undefined)])
  if (!past.length && !last) throw new Error(`${code}: veri yok`)
  if (!(tf in DAILY)) throw new NoCandles(`${code} için yalnızca günlük, haftalık ve aylık grafik var.`)
  let prev = past[0]?.[1]
  const list: Candle[] = past.map(([timestamp, close]) => {
    const open = prev ?? close
    prev = close
    return { timestamp, open, high: Math.max(open, close), low: Math.min(open, close), close, volume: 0 }
  })
  if (last) {
    while (list.length && list[list.length - 1].timestamp >= last.timestamp) list.pop()
    list.push(last)
  }
  closeOnly.add(symbol)
  const by = DAILY[tf]
  return by ? aggregate(list, by) : list
}
