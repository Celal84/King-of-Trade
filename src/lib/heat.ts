import { positionsOf, thesesOf, type Tx } from '../store/portfolio'
import { getSymbol } from '../data/symbols'

export interface OpenRow { symbol: string; qty: number; avg: number; price: number; fx: number; value: number; stop?: number; target?: number; setup?: string; reason?: string; review?: number; txId: string; risk: number; r?: number }
type Prices = Record<string, { price: number } | undefined>

/** Açık pozisyonlar, planları ve stopa kadarki riskleri (TL). `r`: şu anki kâr/zararın başlangıç riskine oranı. */
export function openRows(txs: Tx[], prices: Prices): OpenRow[] {
  const usd = prices['USDTRY=X']?.price ?? 0
  const th = thesesOf(txs)
  return positionsOf(txs).filter((p) => p.qty > 0).map((p) => {
    const t = th.get(p.symbol)
    const price = prices[p.symbol]?.price ?? p.avg
    const fx = getSymbol(p.symbol).currency === 'TRY' ? 1 : usd
    const stop = t?.stop
    return {
      symbol: p.symbol, qty: p.qty, avg: p.avg, price, fx, value: p.qty * price * fx, stop, target: t?.target, setup: t?.setup, reason: t?.reason, review: t?.review, txId: t?.txId ?? '',
      risk: stop ? Math.max(0, price - stop) * p.qty * fx : 0, r: stop && p.avg > stop ? (price - p.avg) / (p.avg - stop) : undefined,
    }
  })
}
export const equityOf = (rows: OpenRow[], cash: number) => rows.reduce((a, r) => a + r.value, 0) + cash
