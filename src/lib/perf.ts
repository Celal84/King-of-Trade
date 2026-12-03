import type { Candle } from '../types'
import type { Tx } from '../store/portfolio'

export interface Trade {
  symbol: string; qty: number; entry: number; exit: number; pnl: number; pct: number; opened: number; closed: number; days: number
  setup?: string; reason?: string; exitReason?: string; stop?: number; overridden: boolean
  /** Sonucun başlangıç riskine oranı; stop girilmediyse yok. */
  r?: number
  /** İşlem süresince en iyi ve en kötü nokta (R); günlük mumlardan sonradan eklenir. */
  mfe?: number; mae?: number
}
const DAY = 86_400_000

/** Satışlardan kapanmış işlemleri çıkarır: her satış, o anki ortalama maliyete göre bir işlem sayılır. */
export function closedTrades(txs: Tx[]): Trade[] {
  const open = new Map<string, { qty: number; cost: number; since: number; setup?: string; reason?: string; stop?: number; overridden: boolean }>()
  const out: Trade[] = []
  for (const t of [...txs].sort((a, b) => a.date - b.date)) {
    let p = open.get(t.symbol)
    if (t.side === 'buy') {
      if (!p || p.qty <= 1e-9) p = { qty: 0, cost: 0, since: t.date, overridden: false }
      p.qty += t.qty
      p.cost += t.qty * t.price
      p.setup = t.setup ?? p.setup
      p.reason = t.reason ?? p.reason
      p.stop = t.stop ?? p.stop
      p.overridden ||= !!t.overrides?.length
      open.set(t.symbol, p)
    } else if (p && p.qty > 1e-9) {
      const q = Math.min(t.qty, p.qty)
      const entry = p.cost / p.qty
      const risk = p.stop && entry > p.stop ? entry - p.stop : undefined
      out.push({
        symbol: t.symbol, qty: q, entry, exit: t.price, pnl: (t.price - entry) * q, pct: (t.price / entry - 1) * 100, opened: p.since, closed: t.date,
        days: Math.max(0, Math.round((t.date - p.since) / DAY)), setup: p.setup, reason: p.reason, exitReason: t.exit, stop: p.stop, overridden: p.overridden,
        r: risk ? (t.price - entry) / risk : undefined,
      })
      p.qty -= q
      p.cost -= entry * q
    }
  }
  return out
}

/** İşlem süresindeki en yüksek/en düşük fiyattan MFE/MAE (R) hesaplar. */
export function excursion(t: Trade, candles: Candle[]): Pick<Trade, 'mfe' | 'mae'> {
  const risk = t.stop && t.entry > t.stop ? t.entry - t.stop : undefined
  const k = candles.filter((c) => c.timestamp >= t.opened - DAY && c.timestamp <= t.closed)
  if (!risk || !k.length) return {}
  return { mfe: (Math.max(...k.map((c) => c.high)) - t.entry) / risk, mae: (Math.min(...k.map((c) => c.low)) - t.entry) / risk }
}

export interface Stats { n: number; wins: number; winRate: number; avgWin: number; avgLoss: number; expectancy: number; profitFactor: number; total: number; avgR?: number; avgDays: number; winDays: number; lossDays: number }
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0)

export function stats(list: Trade[]): Stats {
  const [w, l] = [list.filter((t) => t.pnl > 0), list.filter((t) => t.pnl <= 0)]
  const [gain, loss] = [w.reduce((a, t) => a + t.pnl, 0), -l.reduce((a, t) => a + t.pnl, 0)]
  const rs = list.flatMap((t) => (t.r === undefined ? [] : [t.r]))
  return {
    n: list.length, wins: w.length, winRate: list.length ? (w.length / list.length) * 100 : 0, avgWin: mean(w.map((t) => t.pnl)), avgLoss: mean(l.map((t) => t.pnl)),
    expectancy: mean(list.map((t) => t.pnl)), profitFactor: loss > 0 ? gain / loss : gain > 0 ? Infinity : 0, total: gain - loss,
    avgR: rs.length ? mean(rs) : undefined, avgDays: mean(list.map((t) => t.days)), winDays: mean(w.map((t) => t.days)), lossDays: mean(l.map((t) => t.days)),
  }
}

export function groupBy(list: Trade[], key: (t: Trade) => string): [string, Stats][] {
  const m = new Map<string, Trade[]>()
  for (const t of list) m.set(key(t), [...(m.get(key(t)) ?? []), t])
  return [...m].map(([k, v]) => [k, stats(v)] as [string, Stats]).sort((a, b) => b[1].total - a[1].total)
}

/** Kural tabanlı koçluk notları: verideki belirgin alışkanlıkları sade cümlelerle söyler. */
export function coach(list: Trade[]): string[] {
  const s = stats(list)
  if (s.n < 5) return ['Güvenilir bir değerlendirme için en az 5 kapanmış işlem gerekir.']
  const out: string[] = []
  if (s.avgLoss && Math.abs(s.avgLoss) > s.avgWin && s.avgWin > 0) out.push(`Ortalama zarar (${Math.abs(s.avgLoss).toFixed(0)}) ortalama kazançtan (${s.avgWin.toFixed(0)}) büyük: zararlar daha erken kesilmeli.`)
  if (s.lossDays > s.winDays * 1.3 && s.lossDays - s.winDays >= 2) out.push(`Zarardaki işlemler ortalama ${s.lossDays.toFixed(0)} gün, kârdakiler ${s.winDays.toFixed(0)} gün tutulmuş: zarar eden pozisyonlar fazla bekletiliyor.`)
  const [ov, ok] = [list.filter((t) => t.overridden), list.filter((t) => !t.overridden)]
  if (ov.length >= 3 && ok.length >= 3 && stats(ov).expectancy < stats(ok).expectancy) out.push(`Uyarıya rağmen açılan ${ov.length} işlemin beklentisi kurallara uyanlardan düşük: kontrol listesi işe yarıyor.`)
  const noPlan = list.filter((t) => !t.stop)
  if (noPlan.length / s.n > 0.3) out.push(`İşlemlerin %${((noPlan.length / s.n) * 100).toFixed(0)}’inde stop girilmemiş: R ölçümü ve risk kontrolü yapılamıyor.`)
  const gaveBack = list.filter((t) => t.pnl <= 0 && (t.mfe ?? 0) >= 1)
  if (gaveBack.length >= 2) out.push(`${gaveBack.length} işlem önce en az 1R kâra geçip zararla kapanmış: 1R’de stopu maliyete çekmeyi düşünün.`)
  const tight = list.filter((t) => t.pnl > 0 && t.mae !== undefined && t.mae > -0.5)
  if (tight.length >= 3 && tight.length / Math.max(1, s.wins) > 0.6) out.push('Kazanan işlemlerin çoğu stopun yarısına bile yaklaşmamış: stop mesafesi daraltılabilir, miktar artırılabilir.')
  if (s.profitFactor < 1) out.push('Kâr faktörü 1’in altında: toplam zarar toplam kazançtan büyük. Pozisyon boyutunu küçültüp en iyi çalışan kuruluma odaklanın.')
  if (!out.length) out.push('Belirgin bir sorun görünmüyor; aynı kurallarla devam edin.')
  return out
}
