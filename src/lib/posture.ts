import type { Candle } from '../types'
import { cached } from '../adapters/http'
import { scanRows } from '../adapters/ScannerAdapter'
import { INDEX_LIST, INDEX_MEMBERS } from '../data/symbols'
import { indexHealth } from './breadth'

const BROAD = /100|50|30|Tüm|Yıldız|Sınai|Hizmetler|Mali|Katılım|Sürdürülebilirlik|Temettü|Spor/
const DEFENSIVE = /Gıda|Ticaret|Elektrik|İletişim|Sigorta/
const CYCLICAL = /Banka|Metal|İnşaat|Ulaştırma|Turizm|Kimya|Taş Toprak|Bilişim|Teknoloji/
/** Sektör endeksleri (geniş endeksler hariç). */
export const SECTORS = INDEX_LIST.filter(([, n]) => !BROAD.test(n)).map(([c, n]) => [c, n.replace(/^BIST /, '')] as [string, string])

export interface SectorRow { code: string; name: string; n: number; uptrend: number; week: number; month: number; quarter: number; rank: number; shift: number }
export interface Signal { name: string; value: string; good: boolean; note: string }
export interface Posture {
  uptrend: number; n: number; sectors: SectorRow[]; themes: { hot: SectorRow[]; cold: SectorRow[] }
  top: { score: number; label: string; parts: { name: string; value: string; points: number; max: number }[] }
  macro: { label: string; signals: Signal[] }
  ceiling: [number, number]; stance: string; advice: string; composite: number
}
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : NaN)
const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const median = (v: number[]) => {
  const s = v.filter(isFinite).sort((a, b) => a - b)
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN
}
const pc = (v: number, d = 0) => `${v >= 0 ? '+' : ''}${v.toFixed(d).replace('.', ',')}%`
const KEY = 'kot:posture'

/** İşlem öncesi kontrolün okuyabilmesi için son hesaplanan duruş (üç günden eskiyse yok sayılır). */
export function lastPosture(): { stance: string; ceiling: [number, number]; blocked: boolean } | undefined {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { t: number; stance: string; ceiling: [number, number] } | null
    return j && Date.now() - j.t < 3 * 86_400_000 ? { stance: j.stance, ceiling: j.ceiling, blocked: j.ceiling[1] <= 30 } : undefined
  } catch {
    return undefined
  }
}

/** Piyasa duruşu: yükseliş trendindeki hisse oranı, sektör rotasyonu, tepe riski ve makro göstergelerden önerilen hisse oranı. */
export const getPosture = (index: Candle[]): Promise<Posture> =>
  cached('posture', 120_000, async () => {
    const [stocks, refs] = await Promise.all([
      scanRows('turkey', { filter: [{ left: 'type', operation: 'equal', right: 'stock' }], range: [0, 1000] }, ['close', 'SMA50', 'SMA200', 'Perf.W', 'Perf.1M', 'Perf.3M', 'Perf.Y']),
      scanRows('global', { symbols: { tickers: ['BIST:XU100', 'BIST:XBANK', 'BIST:XU030', 'BIST:XUTUM', 'FX_IDC:USDTRY', 'TVC:TR10Y'] } }, ['close', 'SMA50', 'SMA200', 'Perf.1M', 'Perf.3M', 'price_52_week_high']),
    ])
    const q = new Map(Object.entries(stocks).map(([s, d]) => [`${s.slice(5)}.IS`, { c: num(d[0]), s50: num(d[1]), s200: num(d[2]), w: num(d[3]), m: num(d[4]), q: num(d[5]), y: num(d[6]) }]))
    const all = [...q.values()].filter((x) => x.c > 0 && isFinite(x.s50))
    const up = (x: (typeof all)[number]) => x.c > x.s50 && (!isFinite(x.s200) || x.s50 > x.s200)
    const uptrend = (all.filter(up).length / (all.length || 1)) * 100

    const sectors: SectorRow[] = SECTORS.flatMap(([code, name]) => {
      const m = [...INDEX_MEMBERS[code]].flatMap((s) => q.get(s) ?? []).filter((x) => x.c > 0)
      return m.length < 4 ? [] : [{ code, name, n: m.length, uptrend: (m.filter(up).length / m.length) * 100, week: median(m.map((x) => x.w)), month: median(m.map((x) => x.m)), quarter: median(m.map((x) => x.q)), rank: 0, shift: 0 }]
    })
    // Sıra: aylık güç; kayma: haftalık sıranın aylık sıraya göre kaç basamak iyileştiği
    const byMonth = [...sectors].sort((a, b) => b.month - a.month)
    const byWeek = [...sectors].sort((a, b) => b.week - a.week)
    sectors.forEach((s) => ([s.rank, s.shift] = [byMonth.indexOf(s) + 1, byMonth.indexOf(s) - byWeek.indexOf(s)]))
    sectors.sort((a, b) => a.rank - b.rank)
    const strength = (s: SectorRow) => s.uptrend + s.month * 2
    const sorted = [...sectors].sort((a, b) => strength(b) - strength(a))

    const ref = (t: string) => { const d = refs[t] ?? []; return { c: num(d[0]), s50: num(d[1]), s200: num(d[2]), m: num(d[3]), q: num(d[4]), hi: num(d[5]) } }
    const [xu, bank, x30, tum, usd, bond] = ['BIST:XU100', 'BIST:XBANK', 'BIST:XU030', 'BIST:XUTUM', 'FX_IDC:USDTRY', 'TVC:TR10Y'].map(ref)
    const health = indexHealth(index)
    const dist = health?.distribution.length ?? 0
    const leaders = [...all].filter((x) => isFinite(x.y)).sort((a, b) => b.y - a.y).slice(0, Math.max(10, Math.round(all.length * 0.15)))
    const weakLeaders = (leaders.filter((x) => x.c < x.s50).length / (leaders.length || 1)) * 100
    const med = (re: RegExp) => median(sectors.filter((s) => re.test(s.name)).map((s) => s.month))
    const rotation = med(DEFENSIVE) - med(CYCLICAL)
    const nearHigh = isFinite(xu.hi) ? (xu.c / xu.hi) * 100 : 0
    const divergence = nearHigh >= 93 ? clamp((60 - uptrend) / 30) : 0
    const stretch = isFinite(xu.s200) ? (xu.c / xu.s200 - 1) * 100 : 0
    const parts = [
      { name: 'Dağıtım günleri (25 seans)', value: String(dist), points: clamp(dist / 6) * 30, max: 30 },
      { name: 'Lider hisselerde bozulma', value: `%${weakLeaders.toFixed(0)} 50 günlüğün altında`, points: clamp((weakLeaders - 20) / 50) * 25, max: 25 },
      { name: 'Savunmacı sektörlere kayış', value: isFinite(rotation) ? `${pc(rotation, 1)} fark` : '—', points: clamp((isFinite(rotation) ? rotation : 0) / 8) * 15, max: 15 },
      { name: 'Endeks zirvede, katılım zayıf', value: `Zirvenin %${nearHigh.toFixed(0)}’i`, points: divergence * 20, max: 20 },
      { name: 'Endeksin 200 günlüğe uzaklığı', value: pc(stretch), points: clamp((stretch - 15) / 25) * 10, max: 10 },
    ]
    const topScore = Math.round(parts.reduce((a, p) => a + p.points, 0))

    const signals: Signal[] = [
      { name: 'Dolar bazında BIST 100 (3 ay)', value: pc(((1 + xu.q / 100) / (1 + usd.q / 100) - 1) * 100, 1), good: xu.q > usd.q, note: 'Endeks kurdan hızlı yükseliyorsa gerçek getiri vardır' },
      { name: 'Bankalar − endeks (3 ay)', value: pc(bank.q - xu.q, 1), good: bank.q > xu.q, note: 'Bankaların önde olması risk iştahına işaret eder' },
      { name: 'Tüm hisseler − BIST 30 (3 ay)', value: pc(tum.q - x30.q, 1), good: tum.q >= x30.q, note: 'Yükselişe küçük hisseler de katılıyorsa taban geniştir' },
      { name: '10 yıllık tahvil faizi (1 ay)', value: pc(bond.m, 1), good: bond.m <= 0, note: 'Faizin gerilemesi hisse senetleri için olumludur' },
    ].filter((s) => !s.value.includes('NaN'))
    const good = signals.filter((s) => s.good).length
    const macro = { signals, label: good >= 3 ? 'Risk iştahı açık' : good >= 2 ? 'Karışık' : 'Riskten kaçış' }

    const trend = (xu.c > xu.s50 ? 50 : 0) + (xu.c > xu.s200 ? 30 : 0) + (health?.followThrough && xu.c < xu.s50 ? 10 : 0) + (xu.s50 > xu.s200 ? 20 : 0)
    const composite = Math.round(0.35 * clamp(uptrend / 70) * 100 + 0.3 * (100 - topScore) + 0.25 * Math.min(100, trend) + 0.1 * (good / Math.max(1, signals.length)) * 100)
    const [ceiling, stance, advice]: [[number, number], string, string] = composite >= 70 ? [[80, 100], 'Yeni alıma uygun', 'Trend ve katılım güçlü; kurulumlar normal büyüklükte alınabilir.']
      : composite >= 55 ? [[60, 80], 'Seçici alım', 'Yalnızca en güçlü kurulumlar; pozisyonlar normalden biraz küçük tutulmalı.']
        : composite >= 40 ? [[30, 60], 'Temkinli', 'Yeni alımlar yarım büyüklükte; zayıf pozisyonlar azaltılmalı.']
          : [[0, 30], 'Nakit öncelikli', 'Sermayeyi korumak öncelik; yeni alım için takip günü veya katılımın toparlanması beklenmeli.']
    try {
      localStorage.setItem(KEY, JSON.stringify({ t: Date.now(), stance, ceiling }))
    } catch { /* depolama kapalıysa duruş yalnızca ekranda kalır */ }
    return {
      uptrend, n: all.length, sectors, themes: { hot: sorted.slice(0, 3), cold: sorted.slice(-3).reverse() },
      top: { score: topScore, parts, label: topScore >= 60 ? 'Yüksek tepe riski' : topScore >= 40 ? 'Artan risk' : topScore >= 20 ? 'Erken uyarı' : 'Düşük' },
      macro, ceiling, stance, advice, composite,
    }
  })
