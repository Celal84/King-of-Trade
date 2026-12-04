import type { Chart } from 'klinecharts'

export interface Spot { timestamp: number; value: number; x: number; y: number; snapped: boolean }
const finder = { paneId: 'candle_pane' }
type Px = { x?: number; y?: number }

/** Ana bölmedeki (x, y) pikselini fiyat/zaman noktasına çevirir. Mıknatıs açıksa mumun en yakın A/Y/D/K değerine ve mum ortasına yapışır;
 *  mumların dışındaki boşlukta nokta en yakın (ilk/son) muma çekilir. */
export function snapAt(chart: Chart, x0: number, y: number, magnet: boolean): Spot | undefined {
  const raw = (chart.convertFromPixel([{ x: x0, y }], finder) as { timestamp?: number; value?: number; dataIndex?: number }[])[0]
  const list = chart.getDataList()
  if (raw?.value === undefined || !list.length) return undefined
  const k = list[Math.min(list.length - 1, Math.max(0, raw.dataIndex ?? list.length - 1))]
  const px = (value: number) => (chart.convertToPixel([{ timestamp: k.timestamp, value }], finder) as Px[])[0]
  const x = raw.timestamp == null ? (px(raw.value).x ?? x0) : x0
  if (!magnet) return { x, y, timestamp: k.timestamp, value: raw.value, snapped: false }
  const best = [k.open, k.high, k.low, k.close].map((v) => ({ v, at: px(v) })).sort((a, b) => Math.abs((a.at.y ?? 0) - y) - Math.abs((b.at.y ?? 0) - y))[0]
  return { x: best.at.x ?? x, y: best.at.y ?? y, timestamp: k.timestamp, value: best.v, snapped: true }
}

/** Çizim noktalarının ana bölmedeki piksel konumları. */
export const pixelsOf = (chart: Chart, points: { timestamp?: number; value?: number }[]) =>
  (chart.convertToPixel(points.map((p) => ({ timestamp: p.timestamp, value: p.value })), finder) as Px[]).map((p) => ({ x: p.x ?? NaN, y: p.y ?? NaN }))
