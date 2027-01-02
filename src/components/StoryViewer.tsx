import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ExternalLink, LineChart, X } from 'lucide-react'
import type { Picks } from './Stories'
import type { Candle } from '../types'
import { useApp, usePick } from '../store/app'
import { usePortfolio } from '../store/portfolio'
import { MarketRouter } from '../adapters/MarketRouter'
import { openRows } from '../lib/heat'
import { cardOf, type KapCard, type Tone } from '../lib/kap'
import { disclosureUrl } from '../lib/company'
import { displayName, getSymbol } from '../data/symbols'
import { fmt } from '../lib/candles'

const COLOR: Record<Tone, string> = { good: '#26a69a', bad: '#ef5350', info: '#3b6cf6' }
const signed = (v: number, d = 2) => `${v >= 0 ? '+' : ''}${fmt(v, d)}`
const tone = (v: number) => (v >= 0 ? 'text-up' : 'text-down')
const ago = (t: number) => {
  const d = Math.floor((Date.now() - t) / 86_400_000)
  return d <= 0 ? 'Bugün' : d === 1 ? 'Dün' : d < 30 ? `${d} gün önce` : new Date(t).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })
}

function PriceSlide({ symbol }: { symbol: string }) {
  const q = useApp((s) => s.prices[symbol])
  const prices = useApp((s) => s.prices)
  const txs = usePortfolio((s) => s.txs)
  const [k, setK] = useState<Candle[]>([])
  useEffect(() => {
    let alive = true
    MarketRouter.getCandles(symbol, '1d').then((l) => alive && setK(l.slice(-30)), () => undefined)
    return () => {
      alive = false
    }
  }, [symbol])
  const row = openRows(txs, prices).find((r) => r.symbol === symbol)
  const c = k.map((x) => x.close)
  const [lo, hi] = [Math.min(...c), Math.max(...c)]
  const month = c.length > 1 ? (c[c.length - 1] / c[0] - 1) * 100 : undefined
  const line = c.map((v, i) => `${(i / (c.length - 1)) * 300},${74 - ((v - lo) / (hi - lo || 1)) * 68}`).join(' ')
  const cell = (l: string, v: string, cls = '') => <div className="rounded-xl bg-white/5 p-3"><div className="text-[11px] text-white/60">{l}</div><div className={`text-[15px] font-semibold tabular-nums ${cls}`}>{v}</div></div>
  const pnl = row ? (row.price - row.avg) * row.qty * row.fx : 0
  return (
    <div className="space-y-5">
      <div>
        <div className="text-white/60 text-sm">{getSymbol(symbol).name}</div>
        <div className="text-4xl font-bold tabular-nums mt-1">{fmt(q?.price)} <span className="text-xl">₺</span></div>
        {q && <div className={`text-lg font-semibold tabular-nums ${tone(q.change)}`}>{signed(q.change)}% <span className="text-sm font-normal text-white/60">bugün</span></div>}
      </div>
      {c.length > 1 && (
        <div className="rounded-xl bg-white/5 p-3">
          <svg viewBox="0 0 300 80" className="w-full"><polyline fill="none" stroke={(month ?? 0) >= 0 ? COLOR.good : COLOR.bad} strokeWidth="2" strokeLinejoin="round" points={line} /></svg>
          <div className="flex justify-between text-[11px] text-white/60 mt-1"><span>Son 30 işlem günü</span><span className={tone(month ?? 0)}>{signed(month ?? 0, 1)}%</span></div>
        </div>
      )}
      {row ? (
        <div className="grid grid-cols-2 gap-2">
          {cell('Pozisyonunuz', `${fmt(row.qty, row.qty % 1 ? 2 : 0)} adet`)}
          {cell('Değeri', `${fmt(row.value, 0)} ₺`)}
          {cell('Maliyetiniz', `${fmt(row.avg)} ₺`)}
          {cell('Kâr / zarar', `${signed(pnl, 0)} ₺ (${signed((row.price / row.avg - 1) * 100, 1)}%)`, tone(pnl))}
          {row.stop !== undefined && cell('Stopa uzaklık', `${signed((row.stop / row.price - 1) * 100, 1)}%`)}
          {row.target !== undefined && cell('Hedefe uzaklık', `${signed((row.target / row.price - 1) * 100, 1)}%`)}
        </div>
      ) : <p className="text-sm text-white/60">Bu hisse portföyünüzde yok; izleme listenizden gösteriliyor.</p>}
    </div>
  )
}

function KapSlide({ card, onLink }: { card?: KapCard; onLink: (e: React.SyntheticEvent) => void }) {
  if (!card) return <p className="text-white/60 text-sm animate-pulse">Bildirim özetleniyor…</p>
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs"><span className="px-2.5 py-1 rounded-full font-semibold text-white" style={{ background: COLOR[card.tone] }}>{card.tag}</span><span className="text-white/60">KAP · {ago(card.at)}</span></div>
      <h2 className="text-2xl font-bold leading-tight">{card.title}</h2>
      {card.text && <p className="text-[15px] leading-relaxed text-white/90">{card.text}</p>}
      {card.points.length > 0 && (
        <dl className="rounded-xl bg-white/5 divide-y divide-white/10">{card.points.map(([l, v]) => <div key={l} className="flex justify-between gap-4 px-3 py-2 text-sm"><dt className="text-white/60 shrink-0">{l}</dt><dd className="font-semibold text-right">{v}</dd></div>)}</dl>
      )}
      <div className="rounded-xl p-3 text-sm leading-relaxed border-l-4 bg-white/5" style={{ borderColor: COLOR[card.tone] }}><div className="text-[11px] uppercase tracking-wide text-white/60 mb-1">Ne demek?</div>{card.meaning}</div>
      <a className="relative z-20 inline-flex items-center gap-1.5 text-sm text-[#9db6ff]" href={disclosureUrl(card.index)} target="_blank" rel="noreferrer" onPointerDown={onLink} onPointerUp={onLink}>Bildirimin tamamı <ExternalLink size={14} /></a>
    </div>
  )
}

/** Tam ekran hikâye: sağa/sola dokununca ilerler, basılı tutunca durur, yana kaydırınca hisse değişir, aşağı çekince kapanır. */
export default function StoryViewer({ symbols, start, picks, onSeen, onClose }: { symbols: string[]; start: number; picks: Record<string, Picks | null>; onSeen: (s: string) => void; onClose: () => void }) {
  const [at, setAt] = useState({ s: start, i: 0 })
  const [cards, setCards] = useState<Record<number, KapCard>>({})
  const [pause, setPause] = useState(false)
  const down = useRef<{ x: number; y: number; t: number } | null>(null)
  const { setSymbol } = usePick('setSymbol')
  const symbol = symbols[at.s]
  const list = picks[symbol]
  const count = 1 + Math.max(1, list?.length ?? 1)
  const i = Math.min(at.i, count - 1)
  const pick = list?.[i - 1]
  const card = pick && cards[pick.d.index]
  useEffect(() => {
    let alive = true
    // Açılan hissenin üç bildirimi birlikte özetlenir
    list?.forEach((r) => void cardOf(r, displayName(symbol)).then((c) => alive && setCards((x) => ({ ...x, [r.d.index]: c }))))
    if (list) onSeen(symbol)
    return () => {
      alive = false
    }
  }, [symbol, list])
  const go = useCallback((d: 1 | -1) => {
    if (i + d >= 0 && i + d < count) setAt({ s: at.s, i: i + d })
    else if (at.s + d < 0) setAt({ s: at.s, i: 0 })
    else if (at.s + d >= symbols.length) onClose()
    else setAt({ s: at.s + d, i: 0 })
  }, [at.s, i, count, symbols.length, onClose])
  const jump = (d: 1 | -1) => (at.s + d >= symbols.length ? onClose() : setAt({ s: Math.max(0, at.s + d), i: 0 }))
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') go(1)
      else if (e.key === 'ArrowLeft') go(-1)
      else if (e.key === ' ') setPause((p) => !p)
      else if (e.key === 'Escape') onClose()
      else return
      e.preventDefault()
      e.stopPropagation()
    }
    window.addEventListener('keydown', h, true)
    return () => window.removeEventListener('keydown', h, true)
  }, [go, onClose])
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()
  // Okuma süresi metin uzunluğuna göre; bildirim yüklenirken süre başlamaz
  const words = card ? `${card.title} ${card.text} ${card.meaning}`.split(' ').length : 0
  const secs = i === 0 ? 8 : Math.min(28, 7 + words / 3.2)
  const waiting = i > 0 && (list === undefined || (!!pick && !card))
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black flex items-center justify-center text-white select-none" role="dialog" aria-label={`${displayName(symbol)} hikâyesi`}>
      <div className="relative w-full h-full sm:max-w-[420px] sm:max-h-[820px] sm:rounded-2xl overflow-hidden flex flex-col bg-gradient-to-b from-[#1b2436] to-[#0c1018]" style={{ touchAction: 'none', WebkitTouchCallout: 'none', paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
        onPointerDown={(e) => ((down.current = { x: e.clientX, y: e.clientY, t: Date.now() }), setPause(true))}
        onPointerCancel={() => ((down.current = null), setPause(false))}
        onPointerUp={(e) => {
          const d = down.current
          down.current = null
          setPause(false)
          if (!d) return
          const [dx, dy] = [e.clientX - d.x, e.clientY - d.y]
          if (dy > 90 && dy > Math.abs(dx)) return onClose()
          if (Math.abs(dx) > 60) return jump(dx < 0 ? 1 : -1)
          if (Date.now() - d.t > 300 || Math.abs(dx) > 12 || Math.abs(dy) > 12) return
          const r = e.currentTarget.getBoundingClientRect()
          go(e.clientX - r.left < r.width * 0.3 ? -1 : 1)
        }}>
        <div className="flex gap-1 px-3 pt-3">
          {Array.from({ length: count }, (_, n) => (
            <div key={n} className="flex-1 h-[3px] rounded bg-white/25 overflow-hidden">
              {n < i ? <div className="h-full bg-white" /> : n === i && !waiting && <div key={`${symbol}${n}`} className="h-full bg-white story-bar" style={{ animationDuration: `${secs}s`, animationPlayState: pause ? 'paused' : 'running' }} onAnimationEnd={() => go(1)} />}
            </div>
          ))}
        </div>
        <div className="flex items-center gap-2 px-4 py-3">
          <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center text-[9px] font-bold">{displayName(symbol)}</span>
          <div className="flex-1 leading-tight"><b>{displayName(symbol)}</b><div className="text-[11px] text-white/60">{i === 0 ? 'Durum' : list?.length ? `Önemli bildirim ${i}/${list.length}` : 'KAP'}</div></div>
          <button className="p-2" aria-label="Grafiği aç" onPointerDown={stop} onPointerUp={stop} onClick={() => (setSymbol(symbol), onClose())}><LineChart size={20} /></button>
          <button className="p-2 -mr-2" aria-label="Hikâyeyi kapat" onPointerDown={stop} onPointerUp={stop} onClick={onClose}><X size={22} /></button>
        </div>
        <div className="story-body flex-1 min-h-0 overflow-hidden px-5 pt-4 pb-3">
          {i === 0 ? <PriceSlide symbol={symbol} /> : list === undefined ? <KapSlide onLink={stop} /> : pick ? <KapSlide card={card} onLink={stop} />
            : <p className="text-white/70">{list === null ? 'KAP bildirimleri şu an alınamadı.' : 'Son 6 ayda öne çıkan bir KAP bildirimi yok.'}</p>}
        </div>
        <p className="px-5 pb-3 text-[10px] text-white/40">{i > 0 ? 'Özet, KAP metninden otomatik çıkarılır; yatırım tavsiyesi değildir.' : 'Dokun: ileri · basılı tut: durdur · yana kaydır: sonraki hisse'}</p>
      </div>
    </div>, document.body)
}
