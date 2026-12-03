import { scanRows } from '../adapters/ScannerAdapter'

export interface DivWatch { code: string; state: 'Sorun yok' | 'Dikkat' | 'Gözden geçir'; yield: number; flags: string[] }
const COLS = ['dividends_yield_current', 'dividend_payout_ratio_ttm', 'dps_common_stock_prim_issue_yoy_growth_fy', 'earnings_per_share_diluted_yoy_growth_ttm', 'debt_to_equity', 'free_cash_flow_ttm', 'continuous_dividend_payout']
const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : NaN)
const pc = (v: number) => `%${Math.abs(v).toFixed(0)}`

/** Temettü gözetimi: portföydeki temettü hisselerinde kesinti, aşırı ödeme oranı, kâr düşüşü, borç ve nakit akışı uyarıları. */
export async function dividendWatch(codes: string[]): Promise<DivWatch[]> {
  if (!codes.length) return []
  const rows = await scanRows('turkey', { symbols: { tickers: codes.map((c) => `BIST:${c}`) } }, COLS)
  return Object.entries(rows).flatMap(([s, d]) => {
    const [y, payout, dps, eps, debt, fcf, years] = d.map(num)
    if (!(y > 0) && !(years > 0)) return []
    const flags: string[] = []
    const cut = dps <= -10
    if (cut) flags.push(`Hisse başı temettü ${pc(dps)} düştü`)
    else if (dps < 0) flags.push(`Hisse başı temettü ${pc(dps)} geriledi`)
    if (payout > 100) flags.push(`Ödeme oranı ${pc(payout)}: kârdan fazlası dağıtılıyor`)
    if (eps <= -30) flags.push(`Hisse başı kâr ${pc(eps)} düştü`)
    if (debt > 2) flags.push(`Borç/özsermaye ${debt.toFixed(1).replace('.', ',')}`)
    if (fcf < 0) flags.push('Serbest nakit akışı negatif')
    return [{ code: s.slice(5), yield: isFinite(y) ? y : 0, flags, state: cut || flags.length >= 2 ? 'Gözden geçir' : flags.length ? 'Dikkat' : 'Sorun yok' } as DivWatch]
  })
}
