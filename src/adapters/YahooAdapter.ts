import type { Candle, Fundamentals, Quote, Timeframe } from '../types'
import { aggregate, alignTip, bucket, dropEmpty, markDelayed } from '../lib/candles'
import { cached, hasLiveSource, proxiedJson, type Via } from './http'
import { Snapshot, snapshotTime } from './snapshot'
import { ScannerAdapter } from './ScannerAdapter'
import { NoCandles, closeCandles } from './closes'
import { useApp } from '../store/app'

const BASE = 'https://query1.finance.yahoo.com'
const H = 3600_000
// "max" bazı endekslerde üç aylık mum döndürür; sabit başlangıç tarihiyle her sembolde aylık gelir
const ALL = 'all'
const SINCE = 946_684_800
const PARAMS: Record<Timeframe, [string, string, number?]> = {
  '1m': ['1m', '7d'], '5m': ['5m', '1mo'], '15m': ['15m', '1mo'], '30m': ['30m', '1mo'], '1h': ['60m', '6mo'], '2h': ['60m', '6mo', 2 * H],
  // Haftalık mum günlükten kurulur: kaynak, uzun aralıkta haftalık istense de aylık veri döndürüyor
  '4h': ['60m', '1y', 4 * H], '1d': ['1d', '10y'], '1w': ['1d', '10y', 7 * 24 * H], '1M': ['1mo', ALL],
}

// Yoklamada tüm geçmiş değil yalnızca son mumlar istenir (günlükte 61 KB yerine 1 KB'tan az)
const TAIL: Record<Timeframe, string> = { '1m': '1d', '5m': '1d', '15m': '5d', '30m': '5d', '1h': '5d', '2h': '5d', '4h': '1mo', '1d': '1mo', '1w': '1mo', '1M': '1y' }

interface ChartMeta {
  regularMarketPrice?: number
  chartPreviousClose?: number
  regularMarketChangePercent?: number
  fiftyTwoWeekHigh?: number
  fiftyTwoWeekLow?: number
  currency?: string
  gmtoffset?: number
}
interface ChartResp {
  chart: {
    result?: {
      meta: ChartMeta
      timestamp?: number[]
      indicators: { quote: { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[]; volume: (number | null)[] }[] }
    }[]
  }
}
interface SparkResp { spark: { result?: { symbol: string; response: { meta: ChartMeta }[] }[] } }
interface TsResp { timeseries: { result?: (Record<string, { reportedValue?: { raw: number } }[] | unknown> & { meta: { type: string[] } })[] } }

const chartUrl = (s: string, interval: string, range: string) =>
  `${BASE}/v8/finance/chart/${encodeURIComponent(s)}?interval=${interval}&${range === ALL ? `period1=${SINCE}&period2=${Math.ceil(Date.now() / 86_400_000 + 1) * 86_400}` : `range=${range}`}&includePrePost=false`

async function chart(symbol: string, interval: string, range: string, via: Via = 'all') {
  const j = await proxiedJson<ChartResp>(chartUrl(symbol, interval, range), 6_000, via)
  const r = j.chart.result?.[0]
  if (!r) throw new Error(`${symbol}: veri yok`)
  return r
}

const markLive = (isLive: boolean) => {
  const at = isLive ? null : snapshotTime()
  if (useApp.getState().snapshotAt !== at) useApp.getState().set({ snapshotAt: at })
}

const SLOW_MS = 3_000
/** Canlı kaynak 3 saniyede yanıt vermezse anlık görüntü de istenir; hangisi önce gelirse o kullanılır. */
async function hedged<T>(live: () => Promise<T>, snap: () => Promise<T>, valid: (v: T) => boolean): Promise<T> {
  const check = (v: T) => (valid(v) ? v : Promise.reject(new Error('boş')))
  let done = false
  const main = live().then(check).then((v) => ((done = true), [v, true] as const))
  // Canlı kaynak hata verirse hemen, yanıt vermezse 3 saniye sonra; yanıt verdiyse hiç istenmez
  const spare = Promise.race([new Promise((ok) => setTimeout(ok, SLOW_MS)), main.catch(() => undefined)])
    .then(() => (done ? Promise.reject(new Error('gerekmedi')) : snap())).then(check).then((v) => [v, false] as const)
  const [v, isLive] = await Promise.any([main, spare]).catch((e: AggregateError) => Promise.reject(e.errors[0]))
  markLive(isLive)
  return v
}

async function withFallback<T>(live: () => Promise<T>, snap: () => Promise<T>, valid: (v: T) => boolean = () => true): Promise<T> {
  const liveFirst = hasLiveSource()
  const [first, second] = liveFirst ? [live, snap] : [snap, live]
  try {
    const v = await first()
    if (!valid(v)) throw new Error('boş')
    markLive(liveFirst)
    return v
  } catch {
    const v = await second()
    markLive(!liveFirst)
    return v
  }
}

/** Borsanın yerel gününe kaydırma; 2 saatlik pay yaz saati farkını karşılar. */
const localShift = (m: ChartMeta) => ((m.gmtoffset ?? 0) + 7200) * 1000
const monday = bucket(7 * 24 * H, 4 * 24 * H)
const weekOf = (shift: number) => (t: number) => monday(t + shift)

const Live = {
  async getCandles(symbol: string, tf: Timeframe, via: Via = 'all', tail = false): Promise<Candle[]> {
    const [interval, full, agg] = PARAMS[tf]
    const r = await chart(symbol, interval, tail ? TAIL[tf] : full, via)
    const q = r.indicators.quote[0]
    const out: Candle[] = []
    const ts = r.timestamp ?? []
    ts.forEach((t, i) => {
      const [o, h, l] = [q.open[i], q.high[i], q.low[i]]
      const c = q.close[i] ?? (i === ts.length - 1 ? r.meta.regularMarketPrice : null)
      if (o == null || h == null || l == null || c == null) return
      out.push({ timestamp: t * 1000, open: o, high: Math.max(h, c), low: Math.min(l, c), close: c, volume: q.volume[i] ?? 0 })
    })
    const list = alignTip(dropEmpty(symbol, interval, out), interval, localShift(r.meta))
    if (tf === '1w') return aggregate(list, weekOf(localShift(r.meta)))
    return agg ? aggregate(list, bucket(agg)) : list
  },

  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const out: Record<string, Quote> = {}
    for (let i = 0; i < symbols.length; i += 20) {
      const batch = symbols.slice(i, i + 20)
      try {
        const j = await proxiedJson<SparkResp>(`${BASE}/v7/finance/spark?symbols=${batch.map(encodeURIComponent).join(',')}&range=1d&interval=1d`, QUOTE_TTL)
        for (const r of j.spark.result ?? []) {
          const m = r.response[0]?.meta
          if (m?.regularMarketPrice == null) continue
          const prev = m.chartPreviousClose
          out[r.symbol] = { price: m.regularMarketPrice, change: m.regularMarketChangePercent ?? (prev ? (m.regularMarketPrice / prev - 1) * 100 : 0) }
        }
      } catch {
        /* sessiz: bir sonraki döngüde tekrar denenir */
      }
    }
    return out
  },

  async getFundamentals(symbol: string): Promise<Fundamentals> {
    const now = Math.floor(Date.now() / 1000)
    const types = ['trailingPeRatio', 'trailingPbRatio', 'trailingMarketCap']
    const [meta, ts] = await Promise.all([
      chart(symbol, '1d', '5d').then((r) => r.meta).catch(() => ({}) as ChartMeta),
      proxiedJson<TsResp>(`${BASE}/ws/fundamentals-timeseries/v1/finance/timeseries/${encodeURIComponent(symbol)}?type=${types.join(',')}&period1=${now - 86400 * 400}&period2=${now}`, 3600_000).catch(() => null),
    ])
    const last = (type: string) => {
      const r = ts?.timeseries.result?.find((x) => x.meta.type[0] === type)
      const arr = r?.[type] as { reportedValue?: { raw: number } }[] | undefined
      return arr?.filter(Boolean).at(-1)?.reportedValue?.raw
    }
    return {
      pe: last(types[0]), pb: last(types[1]), marketCap: last(types[2]),
      high52: meta.fiftyTwoWeekHigh, low52: meta.fiftyTwoWeekLow, price: meta.regularMarketPrice, currency: meta.currency,
    }
  },
}

// BIST dışı Yahoo fiyatları (döviz, emtia) Worker üzerinden gelir; kota için 30 saniyede bir yenilenir
const QUOTE_TTL = 30_000
const FALLBACK_TTL = 10_000
const BULK = 40
const ROTATE_MAX = 200
let cursor = 0
let seeded = ''

/** Uzun listelerde her çağrıda sıradaki 40 sembol canlı yenilenir; ilk çağrıda tüm liste anlık görüntüden doldurulur.
 *  Böylece istek sayısı sabit kalırken listedeki fiyatlar sürekli güncellenir. */
async function rotating(symbols: string[]): Promise<Record<string, Quote>> {
  const window = Array.from({ length: BULK }, (_, i) => symbols[(cursor + i) % symbols.length])
  cursor = (cursor + BULK) % symbols.length
  const live = Live.getQuotes(window)
  const key = `${symbols.length}:${symbols[0]}`
  if (seeded === key) return live
  seeded = key
  const [snap, fresh] = await Promise.all([Snapshot.getQuotes(symbols).catch(() => ({})), live])
  return { ...snap, ...fresh }
}
const notEmpty = (v: object) => (Array.isArray(v) ? v.length > 0 : Object.keys(v).length > 0)

function viaYahoo(symbols: string[]): Promise<Record<string, Quote>> {
  if (symbols.length <= BULK) return withFallback(() => Live.getQuotes(symbols), () => Snapshot.getQuotes(symbols), notEmpty)
  if (!hasLiveSource() || symbols.length > ROTATE_MAX) return Snapshot.getQuotes(symbols).catch(() => Live.getQuotes(symbols))
  return rotating(symbols)
}

/** Yedek yol Worker kotasını harcar: aynı liste için en çok 10 saniyede bir çağrılır. */
const fallback = (symbols: string[]) => cached(`yq:${[...symbols].sort().join(',')}`, FALLBACK_TTL, () => viaYahoo(symbols))

/** Yahoo'nun tanımadığı semboller: her yoklamada yeniden denenmez. */
const unknown = new Set<string>()

async function candles(symbol: string, tf: Timeframe): Promise<Candle[]> {
  if (unknown.has(symbol)) return closeCandles(symbol, tf)
  // Sıra: kendi sunucumuz → anlık görüntü (hızlı, gecikmeli olabilir) → genel vekiller (yavaş)
  const own = hasLiveSource()
  let missing = false
  try {
    return await (own ? hedged : withFallback)(() => Live.getCandles(symbol, tf, own ? 'own' : 'public').catch((e: unknown) => {
      missing = e instanceof Error && e.message === 'HTTP 404'
      throw e
    }), () => Snapshot.getCandles(symbol, tf).then((l) => markDelayed(l, own)), notEmpty)
  } catch (e) {
    if (missing && symbol.endsWith('.IS')) {
      // Yalnızca Yahoo'nun "yok" dediği semboller kapanış verisiyle açılır; bağlantı hatasında kullanılmaz
      return closeCandles(symbol, tf).then((list) => {
        unknown.add(symbol)
        return list
      }, (other: unknown) => {
        if (other instanceof NoCandles) unknown.add(symbol)
        throw other instanceof NoCandles ? other : e
      })
    }
    if (missing || !own) throw e
    return Live.getCandles(symbol, tf, 'public')
  }
}

export const YahooAdapter = {
  getCandles: candles,
  /** Yalnızca son mumlar; canlı kaynak yoksa veya yanıt vermezse hata verir. */
  getTail: (symbol: string, tf: Timeframe): Promise<Candle[]> => (unknown.has(symbol) || !hasLiveSource() ? candles(symbol, tf) : Live.getCandles(symbol, tf, 'own', true).then((l) => {
    if (l.length) markLive(true)
    return l
  })),
  /** Fiyatlar tek istekte doğrudan tarama kaynağından alınır; orada olmayan veya alınamayan semboller Yahoo'dan (Worker) gelir. */
  async getQuotes(symbols: string[]): Promise<Record<string, Quote>> {
    const direct = symbols.filter(ScannerAdapter.supports)
    const rest = symbols.filter((s) => !direct.includes(s))
    const [a, b] = await Promise.all([
      direct.length ? ScannerAdapter.getQuotes(direct).then((q) => (notEmpty(q) ? q : fallback(direct)), () => fallback(direct)) : {},
      rest.length ? fallback(rest) : {},
    ])
    return { ...a, ...b }
  },
  getFundamentals: (symbol: string): Promise<Fundamentals> =>
    Snapshot.getFundamentals(symbol).catch(() => Live.getFundamentals(symbol)),
}
