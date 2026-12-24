export type Category = 'BIST' | 'EMTIA' | 'SENTETIK'
export type Source = 'yahoo' | 'synthetic'
export type Currency = 'TRY' | 'USD'
export type Timeframe = '1m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '1w' | '1M'
export type CandleKind = 'candle' | 'hollow' | 'heikin' | 'line' | 'area'
export type Layout = '1x1' | '1x2' | '1x3' | '2x2' | '2x3'
export type Ccy = 'ORG' | 'TRY' | 'USD' | 'EUR'

export interface SymbolInfo {
  symbol: string
  name: string
  category: Category
  source: Source
  currency: Currency
  sector?: string
}

export interface Candle {
  timestamp: number
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export interface Quote {
  price: number
  change: number
}

export interface Fundamentals {
  pe?: number
  pb?: number
  marketCap?: number
  high52?: number
  low52?: number
  price?: number
  currency?: string
  stats?: Record<string, number | null>
}

export interface Universe {
  t: number
  cols: string[]
  idx: Record<string, string[]>
  s: Record<string, (number | null)[]>
}

export const TIMEFRAMES: Timeframe[] = ['1m', '5m', '15m', '30m', '1h', '2h', '4h', '1d', '1w', '1M']

/** Zaman dilimlerinin ekranda görünen kısa adları. */
export const TF_LABEL: Record<Timeframe, string> = { '1m': '1 dk', '5m': '5 dk', '15m': '15 dk', '30m': '30 dk', '1h': '1 sa', '2h': '2 sa', '4h': '4 sa', '1d': 'Gün', '1w': 'Hafta', '1M': 'Ay' }
