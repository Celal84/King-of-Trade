import type { Candle } from '../types'
import { scanRows } from '../adapters/ScannerAdapter'
import { Snapshot } from '../adapters/snapshot'
import { MarketRouter } from '../adapters/MarketRouter'

export type SetupKind = 'burst' | 'hammer' | 'earnings' | 'parabolic' | 'canslim'
export const SETUP_INFO: Record<SetupKind, { label: string; setup: string; help: string }> = {
  burst: { label: 'Momentum Patlaması', setup: 'Momentum', help: 'Gün içinde en az %4 yükselen, hacmi artan, günü tepeye yakın kapatan ve öncesinde dar bantta bekleyen hisseler. 3–5 günlük devam hareketi için izlenir; stop günün dibidir.' },
  hammer: { label: 'Satış Tükenişi (Çekiç)', setup: 'Geri çekilme', help: 'Yükseliş trendindeyken geri çekilmiş, bugün uzun alt fitilli çekiç mumu yapıp önceki dibin üstüne dönen hisseler. Giriş çekicin tepesinin üstü, stop dibidir.' },
  earnings: { label: 'Bilanço Sonrası Güç', setup: 'Bilanço', help: 'Son 30 günde bilanço açıklayıp olumlu tepki veren hisseler; boşluk büyüklüğü, önceki trend, hacim ve 50/200 günlük ortalamaya göre 0–100 puan ve A–D notu.' },
  parabolic: { label: 'Aşırı Uzamış (Uyarı)', setup: 'Diğer', help: 'Ortalamalarından çok uzaklaşmış, kısa sürede aşırı yükselmiş hisseler. Alım adayı değil; elinizdeyse kâr almayı, yoksa kovalamamayı hatırlatır.' },
  canslim: { label: 'CANSLIM Uyarlaması', setup: 'Kırılım', help: 'Çeyreklik ve yıllık kâr büyümesi güçlü, zirvesine yakın, göreli gücü yüksek hisseler. Kurumsal sahiplik (I) verisi olmadığı için altı bileşenle puanlanır.' },
}
export interface SetupRow { code: string; price: number; change: number; score: number; grade?: string; notes: string[]; entry?: number; stop?: number }

const COLS = ['close', 'open', 'high', 'low', 'change', 'volume', 'average_volume_10d_calc', 'relative_volume_10d_calc', 'SMA20', 'SMA50', 'SMA200', 'RSI', 'Perf.W', 'Perf.1M', 'Perf.3M', 'Perf.Y',
  'price_52_week_high', 'earnings_release_date', 'earnings_per_share_diluted_yoy_growth_fq', 'earnings_per_share_diluted_yoy_growth_ttm', 'total_revenue_yoy_growth_fq', 'High.1M'] as const
type Q = { code: string } & Record<'c' | 'o' | 'h' | 'l' | 'chg' | 'vol' | 'av10' | 'rv' | 's20' | 's50' | 's200' | 'rsi' | 'pw' | 'pm' | 'p3' | 'py' | 'hi52' | 'earn' | 'epsQ' | 'epsY' | 'revQ' | 'hi1m', number>
const KEYS = ['c', 'o', 'h', 'l', 'chg', 'vol', 'av10', 'rv', 's20', 's50', 's200', 'rsi', 'pw', 'pm', 'p3', 'py', 'hi52', 'earn', 'epsQ', 'epsY', 'revQ', 'hi1m'] as const
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : NaN)
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const pct = (v: number, d = 0) => `%${v.toFixed(d).replace('.', ',')}`
const DAY = 86_400_000
const MAX_CANDLES = 30
const candlesOf = (code: string) => Snapshot.getCandles(`${code}.IS`, '1d').catch(() => MarketRouter.getCandles(`${code}.IS`, '1d')).catch(() => [] as Candle[])
/** Kapanışın gün aralığındaki yeri (0 = dip, 1 = tepe). */
const loc = (q: { c: number; h: number; l: number }) => (q.h > q.l ? (q.c - q.l) / (q.h - q.l) : 0.5)

function burst(q: Q, k: Candle[]): SetupRow | undefined {
  const prev = k.slice(-6, -1)
  const [last, before] = [k[k.length - 1], k[k.length - 2]]
  if (prev.length < 5 || !last || !before) return undefined
  // Önceki beş günün bandı ne kadar darsa kırılım o kadar anlamlıdır; bir önceki gün zaten koşmuş olmamalı
  const band = ((Math.max(...prev.map((c) => c.high)) - Math.min(...prev.map((c) => c.low))) / before.close) * 100
  const prevChg = (before.close / k[k.length - 3].close - 1) * 100
  const run3 = (before.close / k[k.length - 5].close - 1) * 100
  // Geçmiş veri testi (BIST 100, 3 yıl): 200 günlük ortalamanın altındaki kırılımlar 20 günde piyasanın gerisinde kaldı (−%0,7), üstündekiler önünde (+%0,4)
  if (last.volume <= before.volume || prevChg > 4 || run3 > 12 || (isFinite(q.s200) && q.c < q.s200)) return undefined
  const score = Math.round(35 + clamp((q.chg - 4) / 6) * 20 + clamp((q.rv - 1) / 2) * 15 + clamp((15 - band) / 10) * 20 + clamp((loc(q) - 0.7) / 0.3) * 10)
  return { code: q.code, price: q.c, change: q.chg, score, entry: q.c, stop: q.l, notes: [`Hacim ${q.rv.toFixed(1)}× ortalama`, `Önceki 5 gün bant ${pct(band)}`, `Kapanış gün aralığının ${pct(loc(q) * 100)}’inde`] }
}

function hammer(q: Q, k: Candle[]): SetupRow | undefined {
  const prev = k.slice(-6, -1)
  if (prev.length < 5) return undefined
  const [body, range, lower] = [Math.abs(q.c - q.o), q.h - q.l, Math.min(q.o, q.c) - q.l]
  const floor = Math.min(...prev.map((c) => c.low))
  const undercut = q.l < floor && q.c > floor
  const pull = (1 - q.c / q.hi1m) * 100
  // Geçmiş veri testi: hacimli çekiçler belirgin biçimde daha iyi (20 günde piyasa üstü +%1,0; hacim ≥1,2× iken 10 günde +%1,5); dibi delip geri alma ek getiri sağlamadı
  const score = Math.round(30 + clamp(lower / range - 0.5, 0, 0.3) / 0.3 * 20 + clamp((loc(q) - 0.65) / 0.35) * 15 + (undercut ? 5 : 0) + clamp((q.rv - 0.8) / 1.2) * 30)
  return {
    code: q.code, price: q.c, change: q.chg, score, entry: +(q.h * 1.001).toFixed(2), stop: q.l,
    notes: [`Alt fitil gövdenin ${body > 0 ? (lower / body).toFixed(1) : '∞'} katı`, `Zirveden ${pct(pull)} geri çekilme`, undercut ? 'Önceki 5 günün dibini delip geri aldı' : 'Önceki dibin üstünde kaldı', `Hacim ${q.rv.toFixed(1)}×`],
  }
}

function earnings(q: Q, k: Candle[]): SetupRow | undefined {
  const at = q.earn * 1000
  // Açıklama seans kapandıktan sonra (18:00 TSİ) geldiyse tepki bir sonraki işlem günüdür
  const from = new Date(at).getUTCHours() + 3 >= 18 ? at + 6 * 3_600_000 : at - 18 * 3_600_000
  const i = k.findIndex((c) => c.timestamp >= from)
  if (i < 25) return undefined
  const [day, before] = [k[i], k[i - 1]]
  const move = (day.close / before.close - 1) * 100
  if (move < 2) return undefined
  const gap = (day.open / before.close - 1) * 100
  const trend = (before.close / k[i - 20].close - 1) * 100
  const vr = day.volume / (k.slice(i - 20, i).reduce((a, c) => a + c.volume, 0) / 20 || 1)
  const hold = (q.c / day.close - 1) * 100
  const score = Math.round(clamp(move / 10) * 30 + clamp((trend + 5) / 20) * 20 + clamp((vr - 1) / 2) * 20 + (q.c > q.s200 ? 15 : 0) + (q.c > q.s50 ? 15 : 0))
  return {
    code: q.code, price: q.c, change: q.chg, score, grade: score >= 85 ? 'A' : score >= 70 ? 'B' : score >= 55 ? 'C' : 'D', entry: q.c, stop: +Math.min(day.low, q.c * 0.92).toFixed(2),
    notes: [`${new Date(at).toLocaleDateString('tr-TR')} bilançosu: ilk gün ${pct(move, 1)} (boşluk ${pct(gap, 1)})`, `Hacim ${vr.toFixed(1)}×`, `Önceki 20 gün ${pct(trend)}`, `Tepki gününden beri ${hold >= 0 ? '+' : ''}${hold.toFixed(1).replace('.', ',')}%`],
  }
}

function parabolic(q: Q): SetupRow | undefined {
  const [e20, e50] = [(q.c / q.s20 - 1) * 100, (q.c / q.s50 - 1) * 100]
  const score = Math.round(clamp(e20 / 30) * 30 + clamp(e50 / 60) * 25 + clamp(q.pw / 30) * 20 + clamp((q.rsi - 70) / 20) * 15 + clamp((q.rv - 1) / 2) * 10)
  if (!(score >= 50) || e20 < 12) return undefined
  return { code: q.code, price: q.c, change: q.chg, score, notes: [`20 günlük ortalamanın ${pct(e20)} üstünde`, `50 günlüğün ${pct(e50)} üstünde`, `Haftalık ${pct(q.pw)}`, `RSI ${q.rsi.toFixed(0)}`] }
}

function canslim(q: Q, rs: number, marketOk: boolean): SetupRow | undefined {
  if (!(q.epsQ > 0) || !isFinite(q.py)) return undefined
  const near = (q.c / q.hi52) * 100
  const parts: [string, number, number][] = [
    ['C', clamp(q.epsQ / 50), 20], ['A', clamp((isFinite(q.epsY) ? q.epsY : 0) / 50), 15], ['N', clamp((near - 75) / 20), 15],
    ['S', clamp((q.rv - 0.7) / 1.3), 10], ['L', clamp((rs - 50) / 45), 25], ['M', marketOk ? 1 : 0, 15],
  ]
  const score = Math.round(parts.reduce((a, [, v, w]) => a + v * w, 0))
  if (score < 55) return undefined
  return {
    code: q.code, price: q.c, change: q.chg, score, entry: q.c, stop: +(q.c * 0.92).toFixed(2),
    notes: [`Çeyreklik kâr ${pct(q.epsQ)}`, isFinite(q.epsY) ? `Yıllık kâr ${pct(q.epsY)}` : 'Yıllık kâr verisi yok', `Zirvenin ${pct(near)}’i`, `Göreli güç ${rs.toFixed(0)}`, marketOk ? 'Endeks 50 günlüğün üstünde' : 'Endeks 50 günlüğün altında'],
  }
}

/** Hazır kurulum taraması: tek sorguyla günlük veriler alınır; mum gerektiren kurulumlarda en güçlü adayların günlük mumları incelenir. */
export async function scanSetup(kind: SetupKind, codes: string[] | null, onProgress: (text: string) => void): Promise<SetupRow[]> {
  onProgress('Günlük veriler alınıyor…')
  // `codes` yoksa tüm BIST hisseleri taranır
  const raw = await scanRows('turkey', codes ? { symbols: { tickers: codes.map((c) => `BIST:${c}`) } } : { filter: [{ left: 'type', operation: 'equal', right: 'stock' }], range: [0, 1000] }, [...COLS])
  const all: Q[] = Object.entries(raw).map(([s, d]) => ({ code: s.slice(5), ...Object.fromEntries(KEYS.map((k, i) => [k, num(d[i])])) }) as Q).filter((q) => q.c > 0)
  let rows: SetupRow[] = []
  if (kind === 'parabolic') rows = all.flatMap((q) => parabolic(q) ?? [])
  else if (kind === 'canslim') {
    const sorted = all.map((q) => q.py).filter(isFinite).sort((a, b) => a - b)
    const rank = (v: number) => (sorted.findIndex((x) => x >= v) / Math.max(1, sorted.length - 1)) * 100
    const idx = await scanRows('turkey', { symbols: { tickers: ['BIST:XU100'] } }, ['close', 'SMA50']).then((r) => r['BIST:XU100'], () => undefined)
    rows = all.flatMap((q) => canslim(q, rank(q.py), !idx || num(idx[0]) > num(idx[1])) ?? [])
  } else {
    const now = Date.now()
    const pre = all.filter((q) => kind === 'burst' ? q.chg >= 4 && q.rv >= 1.2 && loc(q) >= 0.7
      : kind === 'hammer' ? (q.c > q.s200 || q.p3 >= 15) && q.h > q.l && Math.min(q.o, q.c) - q.l >= 2 * Math.abs(q.c - q.o) && Math.min(q.o, q.c) - q.l >= 0.5 * (q.h - q.l) && loc(q) >= 0.65 && q.c <= q.hi1m * 0.94
      : q.earn * 1000 <= now && now - q.earn * 1000 <= 30 * DAY)
      .sort((a, b) => (kind === 'earnings' ? b.earn - a.earn : b.rv - a.rv)).slice(0, MAX_CANDLES)
    let done = 0
    const fn = kind === 'burst' ? burst : kind === 'hammer' ? hammer : earnings
    await Promise.all(pre.map(async (q) => {
      const row = fn(q, await candlesOf(q.code))
      if (row) rows.push(row)
      onProgress(`Günlük mumlar inceleniyor ${++done}/${pre.length}`)
    }))
  }
  return rows.sort((a, b) => b.score - a.score).slice(0, 60)
}
