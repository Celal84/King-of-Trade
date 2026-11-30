import { useRef, useState } from 'react'
import type { Chart } from 'klinecharts'
import { fmt } from '../lib/candles'

// Dokunmatik çizim: nokta, parmağın OFFSET piksel üstündeki imlece konur; böylece hedef mum parmağın altında kalmaz.
const OFFSET = 70
const SNAP_COLOR = '#f0b90b'
/** Araç başına gereken nokta sayısı. */
export const TOOL_POINTS: Record<string, number> = {
  segment: 2, rayLine: 2, straightLine: 2, kotArrow: 2, horizontalStraightLine: 1, horizontalRayLine: 2, horizontalSegment: 2, verticalStraightLine: 1, priceLine: 1,
  parallelStraightLine: 3, priceChannelLine: 3, fibonacciLine: 2, kotFibExt: 3, kotGann: 2, kotRect: 2, kotCircle: 2, kotTriangle: 3, kotWave: 6, kotXabcd: 5,
  kotMeasure: 2, kotPosition: 3, kotText: 1, simpleAnnotation: 1, simpleTag: 1, kotEmoji: 1,
}
export interface Placed { timestamp: number; value: number }
interface Spot extends Placed { x: number; y: number; snapped: boolean }

interface Props { chart: Chart; label: string; need: number; magnet: boolean; color: string; onDone: (points: Placed[]) => void; onCancel: () => void }

export default function TouchDraw({ chart, label, need, magnet, color, onDone, onCancel }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const points = useRef<Spot[]>([])
  const [count, setCount] = useState(0)
  const [read, setRead] = useState('')
  const finder = { paneId: 'candle_pane' }

  /** Parmağın üstündeki imleç noktasını bulur; mıknatıs açıksa mumun en yakın A/Y/D/K değerine ve mum ortasına yapışır. */
  const locate = (e: React.PointerEvent): Spot | undefined => {
    const r = canvas.current!.getBoundingClientRect()
    const [x0, y] = [e.clientX - r.left, Math.max(0, e.clientY - r.top - OFFSET)]
    const raw = (chart.convertFromPixel([{ x: x0, y }], finder) as { timestamp?: number; value?: number; dataIndex?: number }[])[0]
    const list = chart.getDataList()
    if (raw?.value === undefined || !list.length) return undefined
    // Mumların dışındaki boşlukta nokta en yakın (ilk/son) muma çekilir
    const k = list[Math.min(list.length - 1, Math.max(0, raw.dataIndex ?? list.length - 1))]
    const x = raw.timestamp == null ? ((chart.convertToPixel([{ timestamp: k.timestamp, value: raw.value }], finder) as { x?: number }[])[0].x ?? x0) : x0
    if (!magnet) return { x, y, timestamp: k.timestamp, value: raw.value, snapped: false }
    const px = (value: number) => (chart.convertToPixel([{ timestamp: k.timestamp, value }], finder) as { x?: number; y?: number }[])[0]
    const best = [k.open, k.high, k.low, k.close].map((v) => ({ v, at: px(v) })).sort((a, b) => Math.abs((a.at.y ?? 0) - y) - Math.abs((b.at.y ?? 0) - y))[0]
    return { x: best.at.x ?? x, y: best.at.y ?? y, timestamp: k.timestamp, value: best.v, snapped: true }
  }

  const paint = (cur?: Spot) => {
    const cv = canvas.current
    const g = cv?.getContext('2d')
    if (!cv || !g) return
    if (cv.width !== cv.clientWidth || cv.height !== cv.clientHeight) [cv.width, cv.height] = [cv.clientWidth, cv.clientHeight]
    g.clearRect(0, 0, cv.width, cv.height)
    const path = [...points.current, ...(cur ? [cur] : [])]
    g.strokeStyle = color
    g.lineWidth = 1.5
    g.beginPath()
    path.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
    g.stroke()
    points.current.forEach((p) => {
      g.fillStyle = color
      g.beginPath()
      g.arc(p.x, p.y, 4, 0, Math.PI * 2)
      g.fill()
    })
    if (!cur) return
    g.setLineDash([4, 4])
    g.strokeStyle = '#9aa0ad'
    g.lineWidth = 1
    g.beginPath()
    g.moveTo(0, cur.y)
    g.lineTo(cv.width, cur.y)
    g.moveTo(cur.x, 0)
    g.lineTo(cur.x, cv.height)
    g.stroke()
    g.setLineDash([])
    g.strokeStyle = cur.snapped ? SNAP_COLOR : '#ffffff'
    g.lineWidth = 2
    g.beginPath()
    g.arc(cur.x, cur.y, cur.snapped ? 7 : 5, 0, Math.PI * 2)
    g.stroke()
  }

  const move = (e: React.PointerEvent) => {
    if (!e.isPrimary) return
    const s = locate(e)
    paint(s)
    setRead(s ? `${fmt(s.value)} · ${new Date(s.timestamp).toLocaleDateString('tr-TR')}${s.snapped ? ' · muma yapıştı' : ''}` : '')
  }
  const up = (e: React.PointerEvent) => {
    if (!e.isPrimary) return
    const s = locate(e)
    if (!s) return
    points.current.push(s)
    setCount(points.current.length)
    paint()
    if (points.current.length >= need) onDone(points.current.map(({ timestamp, value }) => ({ timestamp, value })))
  }
  return (
    <>
      <canvas ref={canvas} className="absolute inset-0 z-20 w-full h-full" style={{ touchAction: 'none' }}
        onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), move(e))} onPointerMove={(e) => e.buttons > 0 && move(e)} onPointerUp={up} onPointerCancel={() => paint()} />
      <div className="absolute top-1 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-x-2 px-2 py-1 w-max max-w-[calc(100%-8px)] rounded-lg bg-panel border border-line shadow-xl text-xs">
        <b>{label}</b><span className="text-mute">nokta {Math.min(count + 1, need)}/{need}</span>
        {read && <span className="tabular-nums">{read}</span>}
        <button className="btn h-7 border border-line" onClick={onCancel}>İptal</button>
      </div>
      {!read && <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-30 px-2 py-1 rounded bg-panel/90 border border-line text-[11px] text-mute text-center">Parmağınızı basılı sürükleyin; nokta, parmağınızın üstündeki halkaya konur. Bırakınca yerleşir.</div>}
    </>
  )
}
