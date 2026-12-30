import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { safeStorage } from '../lib/storage'
import type { BreakerLimits, Rules } from '../lib/risk'

export interface Tx { id: string; symbol: string; side: 'buy' | 'sell'; qty: number; price: number; date: number; note?: string
  /** İşlem planı (alışta): stop, hedef, kurulum türü, gerekçe ve gözden geçirme tarihi. */
  stop?: number; target?: number; setup?: string; reason?: string; review?: number
  /** Satışta çıkış nedeni. */
  exit?: string
  /** Kaydedilirken göz ardı edilen işlem öncesi uyarılar. */
  overrides?: string[]
}
/** Tahsil edilen net temettü (TL). */
export interface Dividend { id: string; symbol: string; date: number; net: number; perShare: number; qty: number; toCash?: boolean }
export interface Position { symbol: string; qty: number; avg: number; cost: number; realized: number; since: number }

interface PortfolioState {
  txs: Tx[]
  /** Elle girilen nakit bakiye (TL). */
  cash: number
  save: (tx: Omit<Tx, 'id'> & { id?: string }) => void
  remove: (id: string) => void
  removeSymbol: (symbol: string) => void
  divs: Dividend[]
  addDiv: (d: Dividend, toCash: boolean) => void
  removeDiv: (id: string) => void
  /** Kullanıcının yok saydığı temettü/sermaye artırımı kayıtları. */
  ignored: string[]
  ignore: (id: string) => void
  addTxs: (list: Tx[]) => void
  setCash: (v: number) => void
  /** Devre kesici sınırları (%, %, adet). */
  limits: BreakerLimits
  setLimits: (l: Partial<BreakerLimits>) => void
  /** İşlem disiplini kuralları (%). */
  rules: Rules
  setRules: (r: Partial<Rules>) => void
}

export const usePortfolio = create<PortfolioState>()(
  persist(
    (set) => ({
      txs: [],
      cash: 0,
      save: (tx) => set((s) => {
        const id = tx.id ?? Math.random().toString(36).slice(2, 10)
        return { txs: [...s.txs.filter((t) => t.id !== id), { ...tx, id }].sort((a, b) => a.date - b.date) }
      }),
      remove: (id) => set((s) => ({ txs: s.txs.filter((t) => t.id !== id) })),
      removeSymbol: (symbol) => set((s) => ({ txs: s.txs.filter((t) => t.symbol !== symbol), divs: s.divs.filter((d) => d.symbol !== symbol), ignored: s.ignored.filter((x) => x.split(':')[1] !== symbol) })),
      divs: [],
      addDiv: (d, toCash) => set((s) => {
        const old = s.divs.find((x) => x.id === d.id)
        return { divs: [...s.divs.filter((x) => x.id !== d.id), { ...d, toCash }], cash: +(s.cash - (old?.toCash ? old.net : 0) + (toCash ? d.net : 0)).toFixed(2) }
      }),
      removeDiv: (id) => set((s) => {
        const old = s.divs.find((d) => d.id === id)
        return { divs: s.divs.filter((d) => d.id !== id), cash: old?.toCash ? +(s.cash - old.net).toFixed(2) : s.cash }
      }),
      ignored: [],
      ignore: (id) => set((s) => ({ ignored: [...new Set([...s.ignored, id])] })),
      addTxs: (list) => set((s) => {
        const ids = new Set(list.map((t) => t.id))
        return { txs: [...s.txs.filter((t) => !ids.has(t.id)), ...list].sort((a, b) => a.date - b.date) }
      }),
      setCash: (cash) => set({ cash }),
      limits: { week: 5, month: 10, streak: 3 },
      setLimits: (l) => set((s) => ({ limits: { ...s.limits, ...l } })),
      rules: { risk: 1, heat: 6, share: 25 },
      setRules: (r) => set((s) => ({ rules: { ...s.rules, ...r } })),
    }),
    { name: 'kot:pf', storage: safeStorage() },
  ),
)

/** İşlemlerden açık pozisyonları türetir: ağırlıklı ortalama maliyet; satışta gerçekleşen kâr/zarar ayrılır. */
export function positionsOf(txs: Tx[]): Position[] {
  const map = new Map<string, Position>()
  for (const t of [...txs].sort((a, b) => a.date - b.date)) {
    const p = map.get(t.symbol) ?? { symbol: t.symbol, qty: 0, avg: 0, cost: 0, realized: 0, since: t.date }
    if (t.side === 'buy') {
      if (p.qty <= 0) p.since = t.date
      p.qty += t.qty
      p.cost += t.qty * t.price
    } else {
      const q = Math.min(t.qty, p.qty)
      p.realized += (t.price - p.avg) * q
      p.qty -= q
      p.cost -= p.avg * q
    }
    p.avg = p.qty > 0 ? p.cost / p.qty : 0
    if (p.qty <= 1e-9) [p.qty, p.cost] = [0, 0]
    map.set(t.symbol, p)
  }
  return [...map.values()]
}

export interface Thesis { symbol: string; txId: string; stop?: number; target?: number; setup?: string; reason?: string; review?: number }
/** Açık pozisyonların işlem planı: pozisyon açıldığından beri girilen alışlardaki en güncel plan alanları. */
export function thesesOf(txs: Tx[]): Map<string, Thesis> {
  const out = new Map<string, Thesis>()
  for (const p of positionsOf(txs)) {
    if (!(p.qty > 0)) continue
    const buys = txs.filter((t) => t.symbol === p.symbol && t.side === 'buy' && t.date >= p.since).sort((a, b) => a.date - b.date)
    const th: Thesis = { symbol: p.symbol, txId: buys[buys.length - 1]?.id ?? '' }
    for (const t of buys) for (const k of ['stop', 'target', 'setup', 'reason', 'review'] as const) if (t[k] !== undefined) (th[k] as unknown) = t[k]
    out.set(p.symbol, th)
  }
  return out
}
