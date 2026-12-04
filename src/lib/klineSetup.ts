import { registerIndicator, registerLocale, registerOverlay, type Coordinate, type DeepPartial, type OverlayTemplate, type Styles } from 'klinecharts'
import type { Candle } from '../types'
import { CUSTOM_MAIN, registerCustomIndicators } from './indicators'

export const UP = '#26a69a'
export const DOWN = '#ef5350'
const LINE = '#2a2e39'
const MUTE = '#787b86'
const TXT = '#d1d4dc'

export const MAIN_PANE_INDICATORS = ['MA', 'EMA', 'SMA', 'BOLL', 'SAR', 'BBI', 'AVP', ...CUSTOM_MAIN]

const axis = { axisLine: { color: LINE }, tickLine: { color: LINE }, tickText: { color: MUTE } }
const cross = { line: { color: '#758696' }, text: { backgroundColor: '#363a45', borderColor: '#363a45' } }

export const DARK: DeepPartial<Styles> = {
  grid: { horizontal: { color: '#1f2430' }, vertical: { color: '#1f2430' } },
  candle: {
    bar: { upColor: UP, downColor: DOWN, upBorderColor: UP, downBorderColor: DOWN, upWickColor: UP, downWickColor: DOWN },
    priceMark: { last: { upColor: UP, downColor: DOWN } },
    tooltip: { text: { color: TXT } },
  },
  indicator: { tooltip: { text: { color: TXT }, icons: [['settings', '⚙'], ['visible', '◐'], ['close', '✕']].map(([id, icon]) => ({
    id, icon, position: 'middle', fontFamily: 'sans-serif', size: 13, color: MUTE, activeColor: '#ffffff', backgroundColor: 'transparent', activeBackgroundColor: 'rgba(41,98,255,0.35)',
    paddingLeft: 3, paddingTop: 1, paddingRight: 3, paddingBottom: 1, marginLeft: 6, marginTop: 6, marginRight: 0, marginBottom: 0,
  })) as never } },
  xAxis: axis,
  yAxis: axis,
  separator: { size: 2, color: LINE, fill: true, activeBackgroundColor: 'rgba(41,98,255,0.25)' },
  crosshair: { horizontal: cross, vertical: cross },
}

export const lineStyle = (color: string, size = 1) => ({ style: 'solid', smooth: false, size, dashedValue: [2, 2], color })
export const COMPARE_SLOTS = ['CMP1', 'CMP2', 'CMP3', 'CMP4']
export const COMPARE_COLORS = ['#f0b90b', '#e040fb', '#00bcd4', '#ff7043']
/** Yeni çizimlere uygulanan stil (renk ve kalınlık). */
export const drawingStyles = (color: string, size: number) => {
  const area = { style: 'stroke_fill', color: `${color}26`, borderColor: color, borderSize: size }
  return { line: { color, size }, polygon: area, circle: area, rect: area }
}
const shape = { needDefaultPointFigure: true, needDefaultXAxisFigure: true, needDefaultYAxisFigure: true }
const poly = (coordinates: Coordinate[]) => ({ type: 'polygon', attrs: { coordinates } })
const label = (x: number, y: number, text: string, bg: string, baseline = 'bottom') => ({
  type: 'text', ignoreEvent: true, attrs: { x, y, text, align: 'left', baseline },
  styles: { color: '#fff', size: 11, backgroundColor: bg, borderSize: 0, paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2 },
})

const FIB = [1, 0.786, 0.618, 0.5, 0.382, 0.236, 0]
/** Sola/sağa uzatılabilen araçlar ve varsayılan uzatma durumu. */
const EXTENDABLE: Record<string, { l: boolean; r: boolean }> = {
  segment: { l: false, r: false }, horizontalSegment: { l: false, r: false }, kotRect: { l: false, r: false }, kotFibExt: { l: false, r: false }, fibonacciLine: { l: true, r: true },
}
/** Aracın uzatma durumu; araç uzatılamıyorsa `undefined`. */
export function extOf(name: string, data: unknown): { l: boolean; r: boolean } | undefined {
  const base = EXTENDABLE[name]
  const d = data && typeof data === 'object' ? (data as { l?: boolean; r?: boolean }) : {}
  return base && { l: d.l ?? base.l, r: d.r ?? base.r }
}

/** Çizgiyi (a→b) seçilen yönlerde grafik kenarına kadar uzatır; sol/sağ, noktaların ekrandaki konumuna göredir. */
function extendLine(a: Coordinate, b: Coordinate, width: number, left: boolean, right: boolean): Coordinate[] {
  const [p, q] = a.x <= b.x ? [a, b] : [b, a]
  if (p.x === q.x) return [p, q]
  const at = (x: number) => ({ x, y: p.y + ((q.y - p.y) * (x - p.x)) / (q.x - p.x) })
  return [left ? at(0) : p, right ? at(width) : q]
}

const SHAPES: OverlayTemplate[] = [
  {
    // Trend çizgisi: kütüphanedeki aynı adlı aracın yerine geçer; extendData { l, r } ile sola/sağa uzatılır
    name: 'segment', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b], bounding, overlay }) => {
      const e = extOf(overlay.name, overlay.extendData)!
      return b ? { type: 'line', attrs: { coordinates: extendLine(a, b, bounding.width, e.l, e.r) } } : []
    },
  },
  {
    name: 'kotRect', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b], bounding, overlay }) => {
      if (!b) return []
      const e = extOf(overlay.name, overlay.extendData)!
      const [x1, x2] = [e.l ? 0 : Math.min(a.x, b.x), e.r ? bounding.width : Math.max(a.x, b.x)]
      return poly([{ x: x1, y: a.y }, { x: x2, y: a.y }, { x: x2, y: b.y }, { x: x1, y: b.y }])
    },
  },
  {
    // Yatay parça: kütüphanedeki aracın uzatılabilir hali (iki nokta aynı fiyatta kalır)
    name: 'horizontalSegment', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b], bounding, overlay }) => {
      const e = extOf(overlay.name, overlay.extendData)!
      return b ? { type: 'line', attrs: { coordinates: [{ x: e.l ? 0 : Math.min(a.x, b.x), y: a.y }, { x: e.r ? bounding.width : Math.max(a.x, b.x), y: a.y }] } } : []
    },
    performEventPressedMove: ({ points, performPoint }) => {
      points[0].value = performPoint.value
      points[1].value = performPoint.value
    },
    performEventMoveForDrawing: ({ currentStep, points, performPoint }) => {
      if (currentStep === 2) points[0].value = performPoint.value
    },
  },
  {
    // Fibonacci düzeltmesi: seviyeler varsayılan olarak iki yana uzar; uzatma kapatılırsa iki nokta arasında kalır
    name: 'fibonacciLine', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b], bounding, overlay, precision }) => {
      if (!b) return []
      const e = extOf(overlay.name, overlay.extendData)!
      const [x1, x2] = [e.l ? 0 : Math.min(a.x, b.x), e.r ? bounding.width : Math.max(a.x, b.x)]
      const [va, vb] = [overlay.points[0].value ?? 0, overlay.points[1].value ?? 0]
      const rows = FIB.map((r) => ({ y: b.y + (a.y - b.y) * r, text: `${(vb + (va - vb) * r).toFixed(precision.price)} (${(r * 100).toFixed(1)}%)` }))
      return [
        { type: 'line', attrs: rows.map((r) => ({ coordinates: [{ x: x1, y: r.y }, { x: x2, y: r.y }] })) },
        { type: 'text', ignoreEvent: true, attrs: rows.map((r) => ({ x: x1, y: r.y, text: r.text, baseline: 'bottom' })), styles: { color: TXT, size: 11, backgroundColor: 'transparent', borderSize: 0 } },
      ]
    },
  },
  {
    name: 'kotTriangle', totalStep: 4, ...shape,
    createPointFigures: ({ coordinates }) => (coordinates.length > 1 ? poly(coordinates) : []),
  },
  {
    name: 'kotCircle', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b] }) =>
      b ? { type: 'circle', attrs: { x: a.x, y: a.y, r: Math.hypot(b.x - a.x, b.y - a.y) } } : [],
  },
  {
    name: 'kotArrow', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b] }) => {
      if (!b) return []
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      const head = [0.4, -0.4].map((d) => ({ x: b.x - 12 * Math.cos(ang + d), y: b.y - 12 * Math.sin(ang + d) }))
      return [
        { type: 'line', attrs: { coordinates: [a, b] } },
        { type: 'polygon', ignoreEvent: true, attrs: { coordinates: [b, ...head] } },
      ]
    },
  },
  {
    // 1: giriş, 2: hedef, 3: zarar durdur → hedef girişin üstündeyse alış, altındaysa satış pozisyonu
    name: 'kotPosition', totalStep: 4, ...shape,
    createPointFigures: ({ overlay, coordinates }) => {
      const [e, t, s] = coordinates
      if (!t) return []
      const [pe, pt, ps] = overlay.points.map((p) => p.value ?? 0)
      const x2 = Math.max(e.x + 140, t.x, s?.x ?? 0)
      const box = (y: number, color: string) => ({
        type: 'rect', attrs: { x: e.x, y: Math.min(e.y, y), width: x2 - e.x, height: Math.abs(y - e.y) }, styles: { style: 'fill', color },
      })
      const pct = (v: number) => `${(((v - pe) / pe) * 100).toFixed(2)}%`
      const figs = [box(t.y, 'rgba(38,166,154,0.25)'), label(e.x, t.y, `Hedef ${pct(pt)}`, UP, t.y < e.y ? 'bottom' : 'top')]
      if (!s) return figs
      const rr = Math.abs(pt - pe) / Math.abs(pe - ps || 1)
      return [...figs, box(s.y, 'rgba(239,83,80,0.25)'), label(e.x, s.y, `Stop ${pct(ps)} · R/R ${rr.toFixed(2)}`, DOWN, s.y > e.y ? 'top' : 'bottom')]
    },
  },
]

const FIB_EXT = [0, 0.618, 1, 1.272, 1.618, 2.618]
const GANN = [1 / 8, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 8]
SHAPES.push(
  {
    // A→B hareketi, C noktasından ileriye yansıtılır
    name: 'kotFibExt', totalStep: 4, ...shape,
    createPointFigures: ({ overlay, coordinates, precision, bounding }) => {
      const [a, b, c] = coordinates
      if (!b) return []
      if (!c) return { type: 'line', attrs: { coordinates: [a, b] } }
      const e = extOf(overlay.name, overlay.extendData)!
      const [x1, x2] = [e.l ? 0 : c.x, e.r ? bounding.width : c.x + 320]
      const [pa, pb, pc] = overlay.points.map((p) => p.value ?? 0)
      return [
        { type: 'line', attrs: { coordinates: [a, b, c] }, styles: { style: 'dashed' } },
        ...FIB_EXT.flatMap((r) => {
          const y = c.y + (b.y - a.y) * r
          return [
            { type: 'line', attrs: { coordinates: [{ x: x1, y }, { x: x2, y }] } },
            { type: 'text', ignoreEvent: true, attrs: { x: e.r ? c.x + 4 : x2 + 4, y: e.r ? y - 8 : y, text: `${r} (${(pc + (pb - pa) * r).toFixed(precision.price)})`, baseline: 'middle' }, styles: { color: TXT, size: 11, backgroundColor: 'transparent', borderSize: 0 } },
          ]
        }),
      ]
    },
  },
  {
    name: 'kotGann', totalStep: 3, ...shape,
    createPointFigures: ({ coordinates: [a, b] }) =>
      b ? GANN.map((r) => ({ type: 'line', attrs: { coordinates: [a, { x: a.x + (b.x - a.x) * 4, y: a.y + (b.y - a.y) * r * 4 }] }, styles: r === 1 ? { size: 2 } : {} })) : [],
  },
  {
    name: 'kotWave', totalStep: 7, ...shape,
    createPointFigures: ({ coordinates }) => [
      { type: 'line', attrs: { coordinates } },
      ...coordinates.map((p, n) => ({ type: 'text', ignoreEvent: true, attrs: { x: p.x, y: p.y - 6, text: String(n), align: 'center', baseline: 'bottom' }, styles: { color: TXT, size: 12, backgroundColor: 'transparent', borderSize: 0 } })),
    ],
  },
)

let done = false

export function setupKline() {
  if (done) return
  done = true
  registerLocale('tr-TR', { time: 'Zaman: ', open: 'A: ', high: 'Y: ', low: 'D: ', close: 'K: ', volume: 'Hacim: ', change: 'Değişim: ', turnover: 'Tutar: ' })

  registerIndicator<{ atr?: number }>({
    name: 'ATR',
    shortName: 'ATR',
    calcParams: [14],
    figures: [{ key: 'atr', title: 'ATR: ', type: 'line' }],
    calc: (list, ind) => {
      const n = ind.calcParams[0] as number
      let prev = 0
      let sum = 0
      return list.map((k, i) => {
        const pc = i ? list[i - 1].close : k.close
        const tr = Math.max(k.high - k.low, Math.abs(k.high - pc), Math.abs(k.low - pc))
        if (i < n) {
          sum += tr
          if (i < n - 1) return {}
          prev = sum / n
        } else prev = (prev * (n - 1) + tr) / n
        return { atr: prev }
      })
    },
  })

  SHAPES.forEach(registerOverlay)
  registerCustomIndicators()

  COMPARE_SLOTS.forEach((name, i) =>
    registerIndicator<{ v?: number }>({
      name,
      shortName: name,
      calcParams: [],
      figures: [{ key: 'v', title: '', type: 'line' }],
      styles: { lines: [lineStyle(COMPARE_COLORS[i], 2)] } as never,
      // Karşılaştırılan sembol, ilk ortak mumda ana sembolün fiyatına eşitlenerek çizilir
      calc: (list, ind) => {
        const other = ((ind.extendData as { list?: Candle[] } | undefined)?.list ?? [])
        let j = -1
        let ratio: number | undefined
        return list.map((k) => {
          while (j + 1 < other.length && other[j + 1].timestamp <= k.timestamp) j++
          if (j < 0) return {}
          ratio ??= k.close / other[j].close
          return { v: other[j].close * ratio }
        })
      },
    }),
  )

  registerOverlay({
    name: 'kotText',
    totalStep: 2,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ overlay, coordinates }) => ({
      type: 'text',
      attrs: { x: coordinates[0].x, y: coordinates[0].y, text: String(overlay.extendData ?? 'Metin'), baseline: 'bottom' },
      styles: { color: TXT, size: 14, backgroundColor: 'rgba(41,98,255,0.25)', borderSize: 0 },
    }),
  })

  // Portföydeki pozisyonun maliyet çizgisi: grafiği boydan boya geçer, solunda maliyet/miktar/kâr-zarar etiketi
  registerOverlay({
    name: 'kotCost',
    totalStep: 2,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ overlay, coordinates, bounding }) => {
      const { text, color } = overlay.extendData as { text: string; color: string }
      const y = coordinates[0].y
      return [
        { type: 'line', ignoreEvent: true, attrs: { coordinates: [{ x: 0, y }, { x: bounding.width, y }] }, styles: { style: 'dashed', dashedValue: [6, 4], color, size: 1 } },
        { type: 'text', ignoreEvent: true, attrs: { x: 6, y: y - 3, text, align: 'left', baseline: 'bottom' }, styles: { color: '#fff', size: 11, backgroundColor: color, borderSize: 0, paddingLeft: 5, paddingRight: 5, paddingTop: 2, paddingBottom: 2, borderRadius: 3 } },
      ]
    },
  })

  registerOverlay({
    name: 'kotEmoji',
    totalStep: 2,
    needDefaultPointFigure: true,
    createPointFigures: ({ overlay, coordinates }) => ({
      type: 'text',
      attrs: { x: coordinates[0].x, y: coordinates[0].y, text: String(overlay.extendData ?? '🙂'), align: 'center', baseline: 'middle' },
      styles: { color: TXT, size: 26, backgroundColor: 'transparent', borderSize: 0 },
    }),
  })

  // Serbest çizim: yol, bağlantı noktasına göre [mum farkı, fiyat] çiftleri olarak saklanır
  registerOverlay({
    name: 'kotBrush',
    totalStep: 2,
    createPointFigures: ({ overlay, coordinates, barSpace, yAxis }) => {
      const path = (overlay.extendData as [number, number][] | undefined) ?? []
      if (!yAxis || !coordinates[0]) return []
      return { type: 'line', attrs: { coordinates: path.map(([d, v]) => ({ x: coordinates[0].x + d * barSpace.bar, y: yAxis.convertToPixel(v) })) } }
    },
  })

  registerOverlay({
    name: 'kotXabcd',
    totalStep: 6,
    ...shape,
    createPointFigures: ({ coordinates }) => [
      ...(coordinates.length >= 3 ? [poly(coordinates.slice(0, 3))] : []),
      ...(coordinates.length >= 5 ? [poly(coordinates.slice(2, 5))] : []),
      { type: 'line', attrs: { coordinates } },
      ...coordinates.map((p, n) => ({ type: 'text', ignoreEvent: true, attrs: { x: p.x, y: p.y - 6, text: 'XABCD'[n], align: 'center', baseline: 'bottom' }, styles: { color: TXT, size: 12, backgroundColor: 'transparent', borderSize: 0 } })),
    ],
  })

  registerOverlay({
    name: 'kotMeasure',
    totalStep: 3,
    needDefaultPointFigure: true,
    needDefaultXAxisFigure: true,
    needDefaultYAxisFigure: true,
    createPointFigures: ({ overlay, coordinates, precision }) => {
      if (coordinates.length < 2) return []
      const [a, b] = coordinates
      const [p1, p2] = overlay.points
      const v1 = p1.value ?? 0
      const diff = (p2.value ?? 0) - v1
      const pct = v1 ? (diff / v1) * 100 : 0
      const bars = (p2.dataIndex ?? 0) - (p1.dataIndex ?? 0)
      const up = diff >= 0
      return [
        {
          type: 'rect',
          attrs: { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) },
          styles: { style: 'fill', color: up ? 'rgba(38,166,154,0.2)' : 'rgba(239,83,80,0.2)' },
        },
        {
          type: 'text',
          ignoreEvent: true,
          attrs: { x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - 6, text: `${diff.toFixed(precision.price)} (${pct.toFixed(2)}%) · ${bars} bar`, align: 'center', baseline: 'bottom' },
          styles: { color: '#fff', size: 12, backgroundColor: up ? UP : DOWN, borderSize: 0, paddingLeft: 4, paddingRight: 4, paddingTop: 2, paddingBottom: 2 },
        },
      ]
    },
  })
}
