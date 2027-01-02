import { useEffect, useMemo, useState } from 'react'
import CorpEvents from './CorpEvents'
import Stories from './Stories'
import { isSection, usePick } from '../store/app'
import { usePortfolio } from '../store/portfolio'
import { useAlerts } from '../store/alerts'
import { alertText } from '../lib/alertEval'
import { equityOf, openRows } from '../lib/heat'
import { breaker } from '../lib/risk'
import { getCalendar, type CalendarRow } from '../lib/marketData'
import { lastPosture } from '../lib/posture'
import { displayName } from '../data/symbols'
import { fmt } from '../lib/candles'

const DAY = 86_400_000
const NEAR = 3
const signed = (v: number, d = 2) => `${v >= 0 ? '+' : ''}${fmt(v, d)}`
const tone = (v: number) => (v >= 0 ? 'text-up' : 'text-down')
interface Note { symbol: string; text: string; level: 0 | 1 | 2 }

/** Güne tek bakış: bugünkü kâr/zarar, ilgilenilmesi gereken pozisyonlar, yaklaşan tarihler ve çalan alarmlar. */
export default function Today({ onPick }: { onPick?: () => void }) {
  const { txs, cash, limits } = usePortfolio()
  const { prices, lists, setSymbol } = usePick('prices', 'lists', 'setSymbol')
  const alerts = useAlerts((s) => s.alerts)
  const [cal, setCal] = useState<CalendarRow[] | null>(null)
  useEffect(() => {
    let alive = true
    getCalendar().then((c) => alive && setCal(c), () => alive && setCal([]))
    return () => {
      alive = false
    }
  }, [])
  const rows = useMemo(() => openRows(txs, prices).map((r) => {
    const change = prices[r.symbol]?.change ?? 0
    return { ...r, change, day: r.value - r.value / (1 + change / 100) }
  }).sort((a, b) => Math.abs(b.day) - Math.abs(a.day)), [txs, prices])
  const day = rows.reduce((a, r) => a + r.day, 0)
  const stock = rows.reduce((a, r) => a + r.value, 0)
  const dayPct = stock - day > 0 ? (day / (stock - day)) * 100 : 0
  const index = prices['XU100.IS']
  const now = Date.now()
  const notes: Note[] = rows.flatMap((r): Note[] => {
    const out: Note[] = []
    if (r.stop) {
      const gap = (r.price / r.stop - 1) * 100
      if (gap <= 0) out.push({ symbol: r.symbol, text: `Stopun altında (${fmt(r.stop)})`, level: 2 })
      else if (gap <= NEAR) out.push({ symbol: r.symbol, text: `Stopa %${fmt(gap, 1)} kaldı (${fmt(r.stop)})`, level: 1 })
    } else out.push({ symbol: r.symbol, text: 'Stop girilmemiş', level: 0 })
    if (r.target) {
      const gap = (r.target / r.price - 1) * 100
      if (gap <= 0) out.push({ symbol: r.symbol, text: `Hedefe ulaştı (${fmt(r.target)})`, level: 1 })
      else if (gap <= NEAR) out.push({ symbol: r.symbol, text: `Hedefe %${fmt(gap, 1)} kaldı (${fmt(r.target)})`, level: 1 })
    }
    if (r.review && r.review <= now) out.push({ symbol: r.symbol, text: 'Gözden geçirme tarihi geldi', level: 1 })
    return out
  }).sort((a, b) => b.level - a.level)
  const tripped = breaker(txs, equityOf(rows, cash), limits).tripped
  const held = new Set(rows.map((r) => displayName(r.symbol)))
  const mine = new Set([...held, ...lists.flatMap((l) => l.symbols.filter((s) => !isSection(s))).map(displayName)])
  const soon = (cal ?? []).filter((c) => mine.has(c.code) && c.at <= now + 14 * DAY)
  const fired = alerts.filter((a) => a.triggeredAt && a.triggeredAt > now - DAY).sort((a, b) => (b.triggeredAt ?? 0) - (a.triggeredAt ?? 0))
  const posture = lastPosture()
  const go = (s: string) => (setSymbol(s), onPick?.())
  const title = (t: string) => <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide">{t}</h4>
  return (
    <div className="p-2 space-y-3 text-xs">
      <Stories />
      <section className="rounded-lg bg-line/40 p-3 space-y-1">
        <div className="flex justify-between text-mute"><span>Bugünkü K/Z</span><span>{new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
        <div className={`text-lg font-semibold tabular-nums ${tone(day)}`}>{signed(day)} ₺ <span className="text-sm">({signed(dayPct)}%)</span></div>
        {index && <div className="tabular-nums">BIST 100 <span className={tone(index.change)}>{signed(index.change)}%</span>{rows.length > 0 && <span className="text-mute"> · endekse göre {signed(dayPct - index.change)} puan</span>}</div>}
        {posture && <div className="text-mute">Piyasa duruşu: <span className="text-txt">{posture.stance}</span> · önerilen hisse oranı %{posture.ceiling[0]}–{posture.ceiling[1]}</div>}
      </section>
      {tripped.length > 0 && <p className="p-2 rounded border border-down text-down">⛔ Devre kesici: {tripped.join('; ')}</p>}
      <CorpEvents />
      {notes.length > 0 && (
        <section className="space-y-1">{title('İlgilenilecekler')}
          <ul className="divide-y divide-line">{notes.map((n) => (
            <li key={n.symbol + n.text}><button className="w-full flex gap-2 py-1.5 text-left" onClick={() => go(n.symbol)}><b className="w-14 shrink-0">{displayName(n.symbol)}</b><span className={n.level === 2 ? 'text-down' : n.level ? 'text-[#f0b90b]' : 'text-mute'}>{n.text}</span></button></li>
          ))}</ul>
        </section>
      )}
      {rows.length > 0 && (
        <section className="space-y-1">{title('Günü en çok etkileyenler')}
          <ul className="divide-y divide-line">{rows.slice(0, 5).map((r) => (
            <li key={r.symbol}><button className="w-full flex gap-2 py-1.5 tabular-nums text-left" onClick={() => go(r.symbol)}><b className="w-14 shrink-0">{displayName(r.symbol)}</b><span className={tone(r.change)}>{signed(r.change)}%</span><span className={`ml-auto ${tone(r.day)}`}>{signed(r.day)} ₺</span></button></li>
          ))}</ul>
        </section>
      )}
      <section className="space-y-1">{title('Yaklaşan bilanço ve temettüler (14 gün)')}
        {cal === null ? <p className="text-mute">Yükleniyor…</p> : soon.length === 0 ? <p className="text-mute">Portföy ve listelerinizde yaklaşan tarih yok.</p> : (
          <ul className="divide-y divide-line">{soon.map((c) => (
            <li key={c.code + c.kind + c.at} className="flex gap-2 py-1.5"><b className="w-14 shrink-0">{c.code}</b><span>{c.kind}{held.has(c.code) && <span className="text-acc"> · portföyünüzde</span>}</span><span className="ml-auto text-mute">{new Date(c.at).toLocaleDateString('tr-TR')}</span></li>
          ))}</ul>
        )}
      </section>
      <section className="space-y-1">{title('Son 24 saatte çalan alarmlar')}
        {fired.length === 0 ? <p className="text-mute">Çalan alarm yok · {alerts.filter((a) => a.active).length} alarm etkin.</p> : (
          <ul className="divide-y divide-line">{fired.map((a) => <li key={a.id} className="flex gap-2 py-1.5"><b className="w-14 shrink-0">{displayName(a.symbol)}</b><span className="flex-1">{alertText(a)}</span><span className="text-mute">{new Date(a.triggeredAt!).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul>
        )}
      </section>
    </div>
  )
}
