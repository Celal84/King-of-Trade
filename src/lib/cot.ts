import { cached } from '../adapters/http'

/** CFTC haftalık pozisyon raporu (COT): [sözleşme kodu, ad, uygulamadaki sembol]. */
const MARKETS: [string, string, string?][] = [
  ['088691', 'Altın', 'GC=F'], ['084691', 'Gümüş', 'SI=F'], ['076651', 'Platin', 'PL=F'], ['085692', 'Bakır', 'HG=F'], ['067651', 'WTI Petrol', 'CL=F'], ['023651', 'Doğalgaz', 'NG=F'],
  ['001602', 'Buğday', 'ZW=F'], ['002602', 'Mısır', 'ZC=F'], ['099741', 'Euro', 'EURUSD=X'], ['096742', 'Sterlin'], ['097741', 'Japon Yeni'], ['098662', 'Dolar Endeksi', 'DX-Y.NYB'],
  ['13874A', 'S&P 500', '^GSPC'], ['209742', 'Nasdaq', '^IXIC'], ['043602', 'ABD 10 Yıllık Tahvil'],
]
export interface CotRow { name: string; symbol?: string; date: number; net: number; change: number; index: number; commercial: number; oi: number; weeks: number; signal: string; tone: 'up' | 'down' | '' }
interface Raw { cftc_contract_market_code: string; report_date_as_yyyy_mm_dd: string; noncomm_positions_long_all: string; noncomm_positions_short_all: string; comm_positions_long_all: string; comm_positions_short_all: string; open_interest_all: string }
const URL = 'https://publicreporting.cftc.gov/resource/6dca-aqww.json'

/** Büyük spekülatörlerin net pozisyonu ve bunun son üç yıllık aralıktaki yeri (COT endeksi, 0–100).
 *  Uçlar kalabalık pozisyon demektir; tersine dönüş riski artar (Shapiro'nun karşıt yaklaşımı). */
export const getCot = (): Promise<CotRow[]> =>
  cached('cot', 3_600_000, async () => {
    const since = new Date(Date.now() - 3 * 365 * 86_400_000).toISOString().slice(0, 10)
    const q = new URLSearchParams({
      $select: 'cftc_contract_market_code,report_date_as_yyyy_mm_dd,noncomm_positions_long_all,noncomm_positions_short_all,comm_positions_long_all,comm_positions_short_all,open_interest_all',
      $where: `cftc_contract_market_code in(${MARKETS.map(([c]) => `'${c}'`).join(',')}) and report_date_as_yyyy_mm_dd > '${since}'`,
      $order: 'report_date_as_yyyy_mm_dd', $limit: '5000',
    })
    const r = await fetch(`${URL}?${q}`, { signal: AbortSignal.timeout(20_000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const raw = (await r.json()) as Raw[]
    return MARKETS.flatMap(([code, name, symbol]) => {
      const rows = raw.filter((x) => x.cftc_contract_market_code === code)
      const nets = rows.map((x) => +x.noncomm_positions_long_all - +x.noncomm_positions_short_all)
      if (nets.length < 26) return []
      const last = rows[rows.length - 1]
      const net = nets[nets.length - 1]
      const [lo, hi] = [Math.min(...nets), Math.max(...nets)]
      const index = hi > lo ? ((net - lo) / (hi - lo)) * 100 : 50
      const [signal, tone]: [string, CotRow['tone']] = index >= 90 ? ['Aşırı kalabalık alım: düşüş riski', 'down'] : index <= 10 ? ['Aşırı kalabalık satış: tepki yükselişi olası', 'up'] : index >= 75 ? ['Alım tarafı kalabalıklaşıyor', ''] : index <= 25 ? ['Satış tarafı kalabalıklaşıyor', ''] : ['Nötr', '']
      return [{ name, symbol, date: new Date(last.report_date_as_yyyy_mm_dd).getTime(), net, change: net - nets[nets.length - 2], index, commercial: +last.comm_positions_long_all - +last.comm_positions_short_all, oi: +last.open_interest_all, weeks: nets.length, signal, tone }]
    })
  })
