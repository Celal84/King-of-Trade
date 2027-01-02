import { Suspense, useEffect, useMemo, useState } from 'react'
import { lazyPart } from '../lib/lazy'
import { isSection, usePick } from '../store/app'
import { positionsOf, usePortfolio } from '../store/portfolio'
import { companyDataReady, getDisclosures } from '../lib/company'
import { pickImportant } from '../lib/kap'
import { displayName, isIndex } from '../data/symbols'
import { fmt } from '../lib/candles'

const StoryViewer = lazyPart(() => import('./StoryViewer'))
const SEEN = 'kot:seen'
const MAX = 15
export type Picks = ReturnType<typeof pickImportant>
const readSeen = (): Record<string, number> => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '{}') as Record<string, number>
  } catch {
    return {}
  }
}

/** Hisse hikâyeleri: portföydeki (yoksa listedeki) hisseler yuvarlak kartlar halinde; renkli halka görülmemiş önemli KAP bildirimi demektir. */
export default function Stories({ className = '' }: { className?: string }) {
  const txs = usePortfolio((s) => s.txs)
  const { lists, listIdx, prices } = usePick('lists', 'listIdx', 'prices')
  const symbols = useMemo(() => {
    const stock = (s: string) => s.endsWith('.IS') && !isIndex(s)
    const held = positionsOf(txs).filter((p) => p.qty > 0 && stock(p.symbol)).map((p) => p.symbol)
    return (held.length ? held : (lists[listIdx]?.symbols ?? []).filter((s) => !isSection(s) && stock(s))).slice(0, MAX)
  }, [txs, lists, listIdx])
  const [picks, setPicks] = useState<Record<string, Picks | null>>({})
  const [seen, setSeen] = useState(readSeen)
  const [open, setOpen] = useState<number | null>(null)
  const key = symbols.join()
  useEffect(() => {
    if (!companyDataReady()) return
    let alive = true
    const queue = key ? key.split(',') : []
    // Üçerli yüklenir; veri kaynağı yorulmaz
    const work = async () => {
      for (let s = queue.shift(); s && alive; s = queue.shift()) {
        const p = await getDisclosures(s).then((d) => pickImportant(d), () => null)
        const id = s
        if (alive) setPicks((x) => ({ ...x, [id]: p }))
      }
    }
    for (let i = 0; i < 3; i++) void work()
    return () => {
      alive = false
    }
  }, [key])
  if (!symbols.length) return null
  const mark = (s: string) => {
    const top = Math.max(0, ...(picks[s] ?? []).map((r) => r.d.index))
    if (!top || seen[s] === top) return
    const next = { ...readSeen(), [s]: top }
    setSeen(next)
    try {
      localStorage.setItem(SEEN, JSON.stringify(next))
    } catch {
      /* depo dolu: yalnızca bu oturumda görüldü sayılır */
    }
  }
  return (
    <>
      <div className={`flex gap-3 overflow-x-auto no-scrollbar ${className}`} aria-label="Hisse hikâyeleri">
        {symbols.map((s, i) => {
          const fresh = !!picks[s]?.length && Math.max(...picks[s]!.map((r) => r.d.index)) > (seen[s] ?? 0)
          const ch = prices[s]?.change
          const name = displayName(s)
          return (
            <button key={s} className="flex flex-col items-center gap-1 shrink-0 w-[58px]" aria-label={`${name} hikâyesi${fresh ? ' (yeni)' : ''}`} onClick={() => setOpen(i)}>
              <span className={`w-[54px] h-[54px] rounded-full p-[2.5px] ${fresh ? 'bg-gradient-to-tr from-[#f0b90b] via-[#ef5350] to-[#7c4dff]' : 'bg-line'}`}>
                <span className="w-full h-full rounded-full bg-panel border-2 border-panel flex items-center justify-center"><span className="w-full h-full rounded-full bg-line/70 flex items-center justify-center text-[11px] font-bold tracking-tight">{name}</span></span>
              </span>
              <span className={`text-[10px] tabular-nums ${ch === undefined ? 'text-mute' : ch >= 0 ? 'text-up' : 'text-down'}`}>{ch === undefined ? '—' : `${ch >= 0 ? '+' : ''}${fmt(ch, 2)}%`}</span>
            </button>
          )
        })}
      </div>
      {open !== null && <Suspense fallback={null}><StoryViewer symbols={symbols} start={open} picks={picks} onSeen={mark} onClose={() => setOpen(null)} /></Suspense>}
    </>
  )
}
