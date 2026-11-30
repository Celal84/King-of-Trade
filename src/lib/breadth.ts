import type { Candle } from '../types'
import { cached } from '../adapters/http'
import { scanRows } from '../adapters/ScannerAdapter'

export interface Breadth { score: number; label: string; n: number; parts: { name: string; value: string; points: number; max: number }[] }
const COLS = ['close', 'change', 'SMA50', 'SMA200', 'price_52_week_high', 'price_52_week_low', 'Perf.1M']
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : undefined)
const NEAR = 0.03

/** Piyasa genişliği: verilen hisselerin ne kadarının yükseliş eğiliminde olduğunu 0–100 arası puanlar (100 = sağlıklı). */
export const getBreadth = (codes: string[]): Promise<Breadth> =>
  cached(`breadth:${codes.length}:${codes[0]}`, 60_000, async () => {
    const rows = Object.values(await scanRows('turkey', { symbols: { tickers: codes.map((c) => `BIST:${c}`) } }, COLS))
    const ok = rows.filter((d) => num(d[0]) !== undefined)
    const n = ok.length || 1
    const share = (f: (d: (typeof ok)[number]) => boolean) => ok.filter(f).length / n
    const g = (d: (typeof ok)[number], i: number) => num(d[i]) ?? NaN
    const [a200, a50, adv, pos] = [share((d) => g(d, 0) > g(d, 3)), share((d) => g(d, 0) > g(d, 2)), share((d) => g(d, 1) > 0), share((d) => g(d, 6) > 0)]
    const [hi, lo] = [share((d) => g(d, 0) >= g(d, 4) * (1 - NEAR)), share((d) => g(d, 0) <= g(d, 5) * (1 + NEAR))]
    const net = hi + lo > 0 ? hi / (hi + lo) : 0.5
    const pctText = (v: number) => `%${(v * 100).toFixed(0)}`
    const parts = [
      { name: '200 günlük ortalamanın üstünde', value: pctText(a200), points: a200 * 25, max: 25 },
      { name: '50 günlük ortalamanın üstünde', value: pctText(a50), points: a50 * 25, max: 25 },
      { name: 'Yeni zirveye yakın / dibe yakın', value: `${pctText(hi)} / ${pctText(lo)}`, points: net * 20, max: 20 },
      { name: 'Bugün yükselenler', value: pctText(adv), points: adv * 15, max: 15 },
      { name: 'Son 1 ayda artıda olanlar', value: pctText(pos), points: pos * 15, max: 15 },
    ]
    const score = Math.round(parts.reduce((s, p) => s + p.points, 0))
    return { score, n: ok.length, parts, label: score >= 70 ? 'Güçlü' : score >= 55 ? 'Sağlıklı' : score >= 40 ? 'Nötr' : score >= 25 ? 'Zayıf' : 'Çok zayıf' }
  })

export interface DayMark { at: number; change: number }
export interface IndexHealth { distribution: DayMark[]; risk: string; followThrough?: DayMark; rallyDay?: number; drawdown: number }
const WINDOW = 25

/** O'Neil yöntemi: dağıtım günleri (hacim artarken ≥ %0,2 düşüş; 25 seans veya %5 yükselişle düşer) ve
 *  dipten sonraki takip günü (rallinin 4. günü ve sonrasında, artan hacimle ≥ %1,25 yükseliş). */
export function indexHealth(k: Candle[]): IndexHealth | undefined {
  if (k.length < 60) return undefined
  const n = k.length
  const chg = (i: number) => (k[i].close / k[i - 1].close - 1) * 100
  const last = k[n - 1].close
  const distribution: DayMark[] = []
  for (let i = n - WINDOW; i < n; i++) {
    if (chg(i) <= -0.2 && k[i].volume > k[i - 1].volume && last < k[i].close * 1.05) distribution.push({ at: k[i].timestamp, change: chg(i) })
  }
  const c = distribution.length
  // Son 60 seansın en düşük kapanışı dip sayılır; ralli o günden başlar
  let low = n - 60
  for (let i = n - 60; i < n; i++) if (k[i].close < k[low].close) low = i
  const peak = Math.max(...k.slice(n - 120).map((x) => x.close))
  let followThrough: DayMark | undefined
  for (let i = low + 4; i < n && !followThrough; i++) {
    if (chg(i) >= 1.25 && k[i].volume > k[i - 1].volume) followThrough = { at: k[i].timestamp, change: chg(i) }
  }
  return {
    distribution, followThrough, rallyDay: n - 1 - low, drawdown: (last / peak - 1) * 100,
    risk: c >= 6 ? 'Yüksek: belirgin kurumsal satış' : c >= 4 ? 'Dikkat: satış baskısı artıyor' : 'Normal',
  }
}
