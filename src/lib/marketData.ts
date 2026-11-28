import { cached, getJson, workerUrl } from '../adapters/http'
import { scanRows, tickerOf } from '../adapters/ScannerAdapter'

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : undefined)

// ---------- Tüm BIST: yükselenler/düşenler, sektörler ve ısı haritası tek sorgudan beslenir
export interface StockRow { code: string; price: number; change: number; volume: number; turnover: number; cap: number }
const ALL_COLS = ['close', 'change', 'volume', 'Value.Traded', 'market_cap_basic']

export const bistAll = (): Promise<StockRow[]> =>
  cached('md:bist', 15_000, async () => {
    const rows = await scanRows('turkey', { filter: [{ left: 'type', operation: 'equal', right: 'stock' }], range: [0, 1000] }, ALL_COLS)
    return Object.entries(rows).flatMap(([s, d]) => {
      const [price, change] = [num(d[0]), num(d[1])]
      return s.startsWith('BIST:') && price !== undefined && change !== undefined
        ? [{ code: s.slice(5), price, change, volume: num(d[2]) ?? 0, turnover: num(d[3]) ?? 0, cap: num(d[4]) ?? 0 }] : []
    })
  })

// ---------- Faiz ve tahvil göstergeleri
export const RATES: [string, string][] = [['TVC:TR02Y', 'TR 2 Yıllık Tahvil %'], ['TVC:TR10Y', 'TR 10 Yıllık Tahvil %'], ['ECONOMICS:TRINTR', 'Politika Faizi %'], ['ECONOMICS:TRIRYY', 'Yıllık Enflasyon %'], ['TVC:US10Y', 'ABD 10 Yıllık Tahvil %']]
export const getRates = (): Promise<Record<string, [number | undefined, number | undefined]>> =>
  cached('md:rates', 60_000, async () => {
    const rows = await scanRows('global', { symbols: { tickers: RATES.map(([t]) => t) } }, ['close', 'change'])
    return Object.fromEntries(Object.entries(rows).map(([k, d]) => [k, [num(d[0]), num(d[1])]]))
  })

// ---------- Teknik özet
export const TECH_INTERVALS: [string, string][] = [['|5', '5 dk'], ['|15', '15 dk'], ['|60', '1 saat'], ['|240', '4 saat'], ['', 'Günlük'], ['|1W', 'Haftalık'], ['|1M', 'Aylık']]
const MA_PERIODS = [10, 20, 50, 100, 200]
const BASE = ['close', 'Recommend.All', 'Recommend.MA', 'Recommend.Other', 'RSI', 'Stoch.K', 'CCI20', 'ADX', 'AO', 'Mom', 'MACD.macd', 'MACD.signal', 'W.R',
  ...MA_PERIODS.flatMap((n) => [`EMA${n}`, `SMA${n}`])]
const EXTRA = ['price_target_average', 'price_target_high', 'price_target_low', 'recommendation_mark', 'currency', 'fundamental_currency_code']

export type Action = 'Al' | 'Sat' | 'Nötr'
export interface TechRow { name: string; value: number; action: Action }
export interface Tech {
  price?: number
  ratings: { all?: number; ma?: number; osc?: number }
  oscillators: TechRow[]
  averages: TechRow[]
  target?: { avg: number; high?: number; low?: number; mark?: number }
}
const by = (buy: boolean, sell: boolean): Action => (buy ? 'Al' : sell ? 'Sat' : 'Nötr')

/** Sembolün seçilen zaman dilimindeki teknik özeti; kaynakta olmayan semboller için undefined. */
export function getTech(symbol: string, interval: string): Promise<Tech | undefined> {
  const ticker = tickerOf(symbol)
  if (!ticker) return Promise.resolve(undefined)
  return cached(`md:tech:${ticker}:${interval}`, 20_000, async () => {
    const d = (await scanRows('global', { symbols: { tickers: [ticker] } }, [...BASE.map((c) => c + interval), ...EXTRA]))[ticker]
    if (!d) return undefined
    const v = (name: string) => num(d[BASE.indexOf(name)])
    const x = (name: string) => num(d[BASE.length + EXTRA.indexOf(name)])
    const price = v('close')
    const osc: [string, number | undefined, (n: number) => Action][] = [
      ['RSI (14)', v('RSI'), (n) => by(n < 30, n > 70)], ['Stokastik %K', v('Stoch.K'), (n) => by(n < 20, n > 80)],
      ['CCI (20)', v('CCI20'), (n) => by(n < -100, n > 100)], ['ADX (14)', v('ADX'), () => 'Nötr'],
      ['Awesome Osilatör', v('AO'), (n) => by(n > 0, n < 0)], ['Momentum (10)', v('Mom'), (n) => by(n > 0, n < 0)],
      ['MACD (12, 26)', v('MACD.macd'), (n) => by(n > (v('MACD.signal') ?? n), n < (v('MACD.signal') ?? n))], ['Williams %R', v('W.R'), (n) => by(n < -80, n > -20)],
    ]
    const avgs = MA_PERIODS.flatMap((n) => [`EMA${n}`, `SMA${n}`]).map((k) => [k.replace(/(\d+)/, ' ($1)'), v(k)] as const)
    // Hedef fiyat şirketin raporlama para biriminde gelir; işlem para birimiyle aynı değilse karşılaştırılamaz, gösterilmez
    const sameCcy = d[BASE.length + EXTRA.indexOf('currency')] === d[BASE.length + EXTRA.indexOf('fundamental_currency_code')]
    const target = sameCcy ? x('price_target_average') : undefined
    return {
      price, ratings: { all: v('Recommend.All'), ma: v('Recommend.MA'), osc: v('Recommend.Other') },
      oscillators: osc.flatMap(([name, value, rule]) => (value === undefined ? [] : [{ name, value, action: rule(value) }])),
      averages: avgs.flatMap(([name, value]) => (value === undefined || price === undefined ? [] : [{ name, value, action: by(price > value, price < value) }])),
      target: target === undefined ? undefined : { avg: target, high: x('price_target_high'), low: x('price_target_low'), mark: x('recommendation_mark') },
    }
  })
}
export const ratingLabel = (v?: number) => (v === undefined ? '—' : v > 0.5 ? 'Güçlü Al' : v > 0.1 ? 'Al' : v >= -0.1 ? 'Nötr' : v >= -0.5 ? 'Sat' : 'Güçlü Sat')

// ---------- Takvim: yaklaşan bilanço ve temettü tarihleri
export interface CalendarRow { code: string; kind: 'Bilanço' | 'Temettü'; at: number }
export const getCalendar = (): Promise<CalendarRow[]> =>
  cached('md:cal', 30 * 60_000, async () => {
    const rows = await scanRows('turkey', { filter: [{ left: 'type', operation: 'equal', right: 'stock' }], range: [0, 1000] }, ['earnings_release_next_date', 'dividend_ex_date_upcoming'])
    const now = Date.now() - 86_400_000
    const out: CalendarRow[] = []
    for (const [s, d] of Object.entries(rows)) {
      if (!s.startsWith('BIST:')) continue
      const [e, v] = [num(d[0]), num(d[1])]
      if (e && e * 1000 > now) out.push({ code: s.slice(5), kind: 'Bilanço', at: e * 1000 })
      if (v && v * 1000 > now) out.push({ code: s.slice(5), kind: 'Temettü', at: v * 1000 })
    }
    return out.sort((a, b) => a.at - b.at)
  })

// ---------- Haberler ve temettü geçmişi (Worker üzerinden)
export interface NewsItem { id: string; title: string; source: string; at: number; url: string }
interface RawNews { items?: { id: string; title: string; source?: string; published: number; link?: string; storyPath?: string }[] }
export const getNews = (symbol?: string): Promise<NewsItem[]> => {
  const ticker = symbol ? tickerOf(symbol) : undefined
  return cached(`md:news:${ticker ?? ''}`, 5 * 60_000, async () => {
    const j = (await getJson(`${workerUrl()}/news${ticker ? `?symbol=${encodeURIComponent(ticker)}` : ''}`, 20_000)) as RawNews
    // Genel akışta kripto yayıncılarının haberleri ayıklanır
    return (j.items ?? []).filter((n) => ticker || !/crypto|coin|kripto/i.test(`${n.source} ${n.id}`)).map((n) => ({ id: n.id, title: n.title, source: n.source ?? '', at: n.published * 1000, url: n.link ?? `https://tr.tradingview.com${n.storyPath ?? ''}` }))
  })
}

export interface CorpAction { at: number; kind: string; cash: number; cashNet: number; bonus: number; rights: number }
export interface CorpInfo { actions: CorpAction[]; target?: number; advice?: string }
interface RawAction { SHHE_TARIH: number; SHT_TANIMI: string; SHHE_NAKIT_TM_ORAN: number; SHHE_NAKIT_TM_ORAN_NET: number; SHHE_BDSZ_IK_ORAN: number; SHHE_BDSZ_TM_ORAN: number; SHHE_BDLI_ORAN: number; HEDEF_FIYAT?: number; ONERI?: string }
export const getCorpActions = (symbol: string): Promise<CorpInfo> =>
  cached(`md:div:${symbol}`, 3600_000, async () => {
    const j = (await getJson(`${workerUrl()}/div?code=${symbol.replace(/\.IS$/, '')}`, 20_000)) as { d?: string }
    const rows = JSON.parse(j.d ?? '[]') as RawAction[]
    return {
      target: rows[0]?.HEDEF_FIYAT || undefined, advice: rows[0]?.ONERI || undefined,
      actions: rows.map((r) => ({ at: r.SHHE_TARIH, kind: r.SHT_TANIMI, cash: r.SHHE_NAKIT_TM_ORAN, cashNet: r.SHHE_NAKIT_TM_ORAN_NET, bonus: r.SHHE_BDSZ_IK_ORAN + r.SHHE_BDSZ_TM_ORAN, rights: r.SHHE_BDLI_ORAN })).sort((a, b) => b.at - a.at),
    }
  })
