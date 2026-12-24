import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import Modal from './Modal'
import SymbolSearch from './SymbolSearch'
import { useApp, type TxDraft } from '../store/app'
import { positionsOf, usePortfolio } from '../store/portfolio'
import { displayName, getSymbol } from '../data/symbols'
import { fmt } from '../lib/candles'
import { breaker, gate, lastLoss } from '../lib/risk'
import { equityOf, openRows } from '../lib/heat'
import { lastPosture } from '../lib/posture'

export const SETUPS = ['Kırılım', 'VCP', 'Geri çekilme', 'Momentum', 'Bilanço', 'Temettü / değer', 'Diğer']
export const EXITS = ['Hedefe ulaştı', 'Stop oldu', 'Tez bozuldu', 'Süre doldu', 'Daha iyi fırsat', 'Diğer']
const dayInput = (ms?: number) => (ms ? new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 10) : '')

const localInput = (ms: number) => new Date(ms - new Date(ms).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
const num = (v: string) => parseFloat(v.replace(',', '.'))

/** Portföye alış/satış işlemi ekler veya var olan işlemi düzenler. */
export default function TxForm({ draft, onClose }: { draft: TxDraft; onClose: () => void }) {
  const { txs, save, cash, limits, rules } = usePortfolio()
  const prices = useApp((s) => s.prices)
  const editing = txs.find((t) => t.id === draft.id)
  const [symbol, setSymbol] = useState(editing?.symbol ?? draft.symbol ?? '')
  const [side, setSide] = useState<'buy' | 'sell'>(editing?.side ?? draft.side ?? 'buy')
  const [qty, setQty] = useState(editing ? String(editing.qty) : '')
  const [price, setPrice] = useState(editing ? String(editing.price) : String(draft.price ?? prices[draft.symbol ?? '']?.price ?? ''))
  const [date, setDate] = useState(localInput(editing?.date ?? Date.now()))
  const [note, setNote] = useState(editing?.note ?? '')
  const [stop, setStop] = useState(String(editing?.stop ?? draft.stop ?? ''))
  const [target, setTarget] = useState(String(editing?.target ?? draft.target ?? ''))
  const [setup, setSetup] = useState(editing?.setup ?? draft.setup ?? '')
  const [reason, setReason] = useState(editing?.reason ?? '')
  const [review, setReview] = useState(dayInput(editing?.review))
  const [exit, setExit] = useState(editing?.exit ?? '')
  const [picking, setPicking] = useState(!symbol)
  const [msg, setMsg] = useState('')
  const held = positionsOf(txs.filter((t) => t.id !== draft.id)).find((p) => p.symbol === symbol)?.qty ?? 0
  const [q, p] = [num(qty), num(price)]
  const st = num(stop)
  // Disiplin kapısı yalnızca yeni alışlarda çalışır; düzenlemede geçmiş karar yeniden sorgulanmaz
  const checks = useMemo(() => {
    if (side !== 'buy' || editing || !symbol || !(q > 0) || !(p > 0)) return []
    const rows = openRows(txs, prices)
    const equity = equityOf(rows, cash)
    const fx = getSymbol(symbol).currency === 'TRY' ? 1 : prices['USDTRY=X']?.price ?? 0
    return gate({
      equity, qty: q * fx, price: p, stop: st > 0 ? st : undefined, heldValue: rows.find((r) => r.symbol === symbol)?.value ?? 0,
      openRisk: rows.reduce((a, r) => a + r.risk, 0), rules, tripped: breaker(txs, equity, limits).tripped, lastLossAt: lastLoss(txs), posture: lastPosture(),
    })
  }, [side, editing, symbol, q, p, st, txs, prices, cash, rules, limits])
  const failed = checks.filter((c) => c.ok === false)
  const pick = (s: string) => {
    setSymbol(s)
    setPicking(false)
    if (!price) setPrice(String(prices[s]?.price ?? ''))
  }
  const submit = () => {
    if (!symbol) return setMsg('Sembol seçin')
    // Bedelsiz paylar sıfır maliyetle kayıtlıdır
    if (!(q > 0) || !(p > 0 || (p === 0 && editing?.price === 0))) return setMsg('Geçerli miktar ve fiyat girin')
    if (side === 'sell' && q > held + 1e-9) return setMsg(`Elinizde ${fmt(held, 2)} adet var; daha fazlası çıkarılamaz`)
    const when = new Date(date).getTime()
    const opt = (v: string) => (num(v) > 0 ? num(v) : undefined)
    const rv = new Date(review).getTime()
    save({
      id: draft.id, symbol, side, qty: q, price: p, date: isFinite(when) ? when : Date.now(), note: note.trim() || undefined,
      ...(side === 'buy' ? { stop: opt(stop), target: opt(target), setup: setup || undefined, reason: reason.trim() || undefined, review: isFinite(rv) ? rv : undefined, overrides: failed.length ? failed.map((c) => c.label) : editing?.overrides } : { exit: exit || undefined }),
    })
    onClose()
  }
  if (picking) return <SymbolSearch onPick={pick} onClose={() => (symbol ? setPicking(false) : onClose())} />
  return (
    <Modal title={editing ? 'İşlemi düzenle' : 'Portföye işlem ekle'} onClose={onClose}>
      <div className="space-y-2 text-xs">
        <button className="btn border border-line w-full justify-start" onClick={() => setPicking(true)}>
          <Search size={14} /> <b>{displayName(symbol)}</b> <span className="text-mute truncate">{getSymbol(symbol).name}</span>
          <span className="ml-auto tabular-nums">{fmt(prices[symbol]?.price)}</span>
        </button>
        <div className="grid grid-cols-2 gap-1">
          <button className={`btn justify-center border ${side === 'buy' ? 'border-up text-up bg-up/10' : 'border-line'}`} onClick={() => setSide('buy')}>Alış (ekle)</button>
          <button className={`btn justify-center border ${side === 'sell' ? 'border-down text-down bg-down/10' : 'border-line'}`} onClick={() => setSide('sell')}>Satış (çıkar)</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1"><span className="text-mute">Miktar (adet)</span><input className="inp" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></label>
          <label className="space-y-1"><span className="text-mute">{side === 'buy' ? 'Maliyet (birim fiyat)' : 'Satış fiyatı'}</span><input className="inp" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        </div>
        <label className="block space-y-1"><span className="text-mute">Tarih ve saat</span><input className="inp" type="datetime-local" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        {side === 'buy' ? (
          <fieldset className="border border-line rounded p-2 space-y-2">
            <legend className="px-1 text-mute">İşlem planı</legend>
            <div className="grid grid-cols-2 gap-2">
              <label className="space-y-1"><span className="text-mute">Stop fiyatı</span><input className="inp" inputMode="decimal" aria-label="Stop fiyatı" value={stop} onChange={(e) => setStop(e.target.value)} /></label>
              <label className="space-y-1"><span className="text-mute">Hedef fiyat</span><input className="inp" inputMode="decimal" aria-label="Hedef fiyat" value={target} onChange={(e) => setTarget(e.target.value)} /></label>
              <label className="space-y-1"><span className="text-mute">Kurulum</span>
                <select className="inp" aria-label="Kurulum" value={setup} onChange={(e) => setSetup(e.target.value)}><option value="">—</option>{SETUPS.map((x) => <option key={x}>{x}</option>)}</select>
              </label>
              <label className="space-y-1"><span className="text-mute">Gözden geçirme tarihi</span><input className="inp" type="date" value={review} onChange={(e) => setReview(e.target.value)} /></label>
            </div>
            <label className="block space-y-1"><span className="text-mute">Neden alıyorum? (tez)</span><input className="inp" aria-label="Tez" value={reason} onChange={(e) => setReason(e.target.value)} /></label>
          </fieldset>
        ) : (
          <label className="block space-y-1"><span className="text-mute">Çıkış nedeni</span>
            <select className="inp" aria-label="Çıkış nedeni" value={exit} onChange={(e) => setExit(e.target.value)}><option value="">—</option>{EXITS.map((x) => <option key={x}>{x}</option>)}</select>
          </label>
        )}
        {checks.length > 0 && (
          <ul className="border border-line rounded p-2 space-y-0.5" aria-label="İşlem öncesi kontrol">
            {checks.map((c) => (
              <li key={c.label} className="flex gap-1.5"><span className={c.ok === false ? 'text-down' : c.ok ? 'text-up' : 'text-mute'}>{c.ok === false ? '✗' : c.ok ? '✓' : '–'}</span>
                <span className="flex-1">{c.label}<span className="block text-[10px] text-mute">{c.detail}</span></span></li>
            ))}
          </ul>
        )}
        <label className="block space-y-1"><span className="text-mute">Not (isteğe bağlı)</span><input className="inp" value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <p className="text-mute">Tutar: <b className="text-txt tabular-nums">{q > 0 && p > 0 ? fmt(q * p, 2) : '—'}</b> {getSymbol(symbol).currency} · Eldeki: {fmt(held, 2)} adet</p>
        {msg && <p className="text-down">{msg}</p>}
        <div className="flex gap-1 justify-end pt-1">
          <button className="btn border border-line" onClick={onClose}>İptal</button>
          <button className={`btn text-white px-4 ${failed.length ? 'bg-down' : 'bg-acc'}`} onClick={submit}>{failed.length ? `${failed.length} uyarıya rağmen kaydet` : 'Kaydet'}</button>
        </div>
      </div>
    </Modal>
  )
}
