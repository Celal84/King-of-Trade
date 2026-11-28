import { useMemo } from 'react'
import type { StockRow } from '../lib/marketData'
import { fmt } from '../lib/candles'

interface Box { row: StockRow; x: number; y: number; w: number; h: number }

/** Dilimle-böl (slice and dice) yerleşimi: alan piyasa değeriyle orantılı, her adımda uzun kenar bölünür. */
function layout(rows: StockRow[], x: number, y: number, w: number, h: number, out: Box[]) {
  if (!rows.length) return
  if (rows.length === 1) return void out.push({ row: rows[0], x, y, w, h })
  const total = rows.reduce((a, r) => a + r.cap, 0)
  let acc = 0
  let cut = 0
  while (cut < rows.length - 1 && acc + rows[cut].cap <= total / 2) acc += rows[cut++].cap
  if (cut === 0) acc = rows[cut++].cap
  const share = acc / total
  if (w >= h) {
    layout(rows.slice(0, cut), x, y, w * share, h, out)
    layout(rows.slice(cut), x + w * share, y, w * (1 - share), h, out)
  } else {
    layout(rows.slice(0, cut), x, y, w, h * share, out)
    layout(rows.slice(cut), x, y + h * share, w, h * (1 - share), out)
  }
}

const color = (change: number) => {
  const a = Math.min(1, Math.abs(change) / 5) * 0.75 + 0.2
  return change >= 0 ? `rgba(38,166,154,${a})` : `rgba(239,83,80,${a})`
}

/** Isı haritası: kutu büyüklüğü piyasa değeri, renk günlük değişim. */
export default function Heatmap({ rows, onPick }: { rows: StockRow[]; onPick: (code: string) => void }) {
  const boxes = useMemo(() => {
    const out: Box[] = []
    layout([...rows].filter((r) => r.cap > 0).sort((a, b) => b.cap - a.cap), 0, 0, 100, 100, out)
    return out
  }, [rows])
  return (
    <div className="relative w-full h-full min-h-[320px]">
      {boxes.map((b) => (
        <button key={b.row.code} className="absolute overflow-hidden border border-bg text-white leading-tight flex flex-col items-center justify-center" title={`${b.row.code} ${fmt(b.row.price)} (${fmt(b.row.change, 2)}%)`}
          style={{ left: `${b.x}%`, top: `${b.y}%`, width: `${b.w}%`, height: `${b.h}%`, background: color(b.row.change), fontSize: Math.max(7, Math.min(14, Math.sqrt(b.w * b.h) * 1.3)) }}
          onClick={() => onPick(b.row.code)}>
          {b.w > 6 && b.h > 5 && <b>{b.row.code}</b>}
          {b.w > 9 && b.h > 9 && <span>{b.row.change >= 0 ? '+' : ''}{fmt(b.row.change, 1)}%</span>}
        </button>
      ))}
    </div>
  )
}
