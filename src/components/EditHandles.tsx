import { useEffect, useRef, useState } from 'react'
import type { Chart } from 'klinecharts'
import { pixelsOf, snapAt, type Spot } from '../lib/snap'
import { fmt } from '../lib/candles'

// Tutamaç, noktanın bu kadar altında durur: parmak tutamacı tutarken nokta ve yapıştığı mum görünür kalır.
const OFFSET = 64
/** Noktaları aynı fiyatta kalması gereken araçlar. */
const LEVEL = ['horizontalSegment', 'horizontalRayLine']

/** Dokunmatik ekranda seçili çizimin noktalarını taşımak için tutamaçlar. */
export default function EditHandles({ chart, id, magnet, onDone }: { chart: Chart; id: string; magnet: boolean; onDone: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  const [, bump] = useState(0)
  const [drag, setDrag] = useState<{ i: number; spot?: Spot } | null>(null)
  const grab = useRef({ dx: 0, dy: 0 })
  const o = chart.getOverlayById(id)
  const pts = o ? pixelsOf(chart, o.points) : []
  const sig = pts.map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';')
  const last = useRef(sig)
  last.current = sig
  // Grafik kaydırılıp yakınlaştırıldıkça tutamaçlar noktaları izler
  useEffect(() => {
    let raf = 0
    const tick = () => {
      const cur = chart.getOverlayById(id)
      const s = cur ? pixelsOf(chart, cur.points).map((p) => `${Math.round(p.x)},${Math.round(p.y)}`).join(';') : ''
      if (s !== last.current) bump((n) => n + 1)
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [chart, id])
  if (!o || o.lock) return null
  const h = box.current?.clientHeight ?? 0
  const move = (i: number, e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    const spot = snapAt(chart, e.clientX - r.left - grab.current.dx, Math.max(0, e.clientY - r.top - grab.current.dy), magnet)
    if (!spot) return
    const level = LEVEL.includes(o.name)
    chart.overrideOverlay({ id, points: o.points.map((p, j) => (j === i ? { timestamp: spot.timestamp, value: spot.value } : { timestamp: p.timestamp, value: level ? spot.value : p.value })) })
    setDrag({ i, spot })
  }
  return (
    <div ref={box} className="absolute inset-0 z-20 pointer-events-none overflow-hidden">
      {pts.map((p, i) => {
        if (!isFinite(p.x) || !isFinite(p.y)) return null
        // Nokta bölmenin dibine yakınsa tutamaç yukarıda kalsın diye kısaltılır
        const ky = Math.min(p.y + OFFSET, Math.max(p.y + 24, h - 18))
        return (
          <div key={i}>
            <i className="absolute w-px bg-acc/60" style={{ left: p.x, top: p.y, height: ky - p.y }} />
            <button
              aria-label={`Nokta ${i + 1} tutamacı`} className="absolute w-9 h-9 -ml-[18px] -mt-[18px] rounded-full border-2 border-acc bg-panel/80 pointer-events-auto flex items-center justify-center text-[10px] text-acc"
              style={{ left: p.x, top: ky, touchAction: 'none' }}
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId)
                const r = box.current!.getBoundingClientRect()
                grab.current = { dx: e.clientX - r.left - p.x, dy: e.clientY - r.top - p.y }
                setDrag({ i })
              }}
              onPointerMove={(e) => drag?.i === i && e.buttons > 0 && move(i, e)}
              onPointerUp={() => (setDrag(null), onDone())}
              onPointerCancel={() => (setDrag(null), onDone())}
            >{i + 1}</button>
          </div>
        )
      })}
      {drag?.spot && (
        <>
          <i className={`absolute w-4 h-4 -ml-2 -mt-2 rounded-full border-2 ${drag.spot.snapped ? 'border-[#f0b90b]' : 'border-white'}`} style={{ left: drag.spot.x, top: drag.spot.y }} />
          <div className="absolute top-11 left-1/2 -translate-x-1/2 px-2 py-1 rounded bg-panel border border-line text-xs tabular-nums whitespace-nowrap">
            {fmt(drag.spot.value)} · {new Date(drag.spot.timestamp).toLocaleDateString('tr-TR')}{drag.spot.snapped ? ' · muma yapıştı' : ''}
          </div>
        </>
      )}
    </div>
  )
}
