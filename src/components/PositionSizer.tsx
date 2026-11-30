import { useEffect, useMemo, useState } from 'react'
import { BellPlus, Wallet } from 'lucide-react'
import { MarketRouter } from '../adapters/MarketRouter'
import { useApp } from '../store/app'
import { useAlerts } from '../store/alerts'
import { positionsOf, usePortfolio } from '../store/portfolio'
import { displayName, getSymbol } from '../data/symbols'
import { atr, breaker, kelly, plan } from '../lib/risk'
import { fmt } from '../lib/candles'

const num = (v: string) => parseFloat(v.replace(',', '.'))

/** Pozisyon büyüklüğü ve işlem planı: sermaye, risk ve stop'tan lot sayısı, hedefler ve portföy riski. */
export default function PositionSizer() {
  const { panes, active, prices, set } = useApp()
  const symbol = panes[active]
  const { txs, cash, limits } = usePortfolio()
  const addAlert = useAlerts((s) => s.add)
  const usd = prices['USDTRY=X']?.price ?? 0
  const value = useMemo(() => positionsOf(txs).reduce((a, p) => a + p.qty * (prices[p.symbol]?.price ?? p.avg) * (getSymbol(p.symbol).currency === 'TRY' ? 1 : usd), 0) + cash, [txs, prices, cash, usd])
  const price = prices[symbol]?.price
  const [equity, setEquity] = useState('')
  const [risk, setRisk] = useState('1')
  const [cap, setCap] = useState('20')
  const [entry, setEntry] = useState('')
  const [stop, setStop] = useState('')
  const [mult, setMult] = useState('2')
  const [win, setWin] = useState('45')
  const [ratio, setRatio] = useState('2')
  const [vol, setVol] = useState<number>()
  const [msg, setMsg] = useState('')
  useEffect(() => {
    let alive = true
    setVol(undefined)
    setEntry(price ? String(price) : '')
    setStop('')
    setMsg('')
    MarketRouter.getCandles(symbol, '1d').then((l) => alive && setVol(atr(l))).catch(() => undefined)
    return () => {
      alive = false
    }
    // Fiyat her değiştiğinde giriş alanı sıfırlanmasın: yalnızca sembol değişince
  }, [symbol])
  const eq = equity ? num(equity) : value
  const [e, s] = [num(entry), num(stop)]
  const p = plan({ equity: eq, riskPct: num(risk), entry: e, stop: s, maxSharePct: num(cap) })
  const half = kelly(num(win), num(ratio)) / 2
  const guard = breaker(txs, value, limits)
  const alarms = () => {
    if (!p) return
    const base = { symbol, tf: '1d' as const, op: 'AND' as const, notify: { app: true, tg: true } }
    addAlert({ ...base, conds: [{ kind: 'price_below', value: s }], message: `${displayName(symbol)} stop ${fmt(s)}` })
    addAlert({ ...base, conds: [{ kind: 'price_above', value: p.targets[1] }], message: `${displayName(symbol)} hedef (2R) ${fmt(p.targets[1])}` })
    setMsg('Stop ve 2R hedef alarmları kuruldu')
  }
  const field = (label: string, v: string, on: (x: string) => void, ph = '') => (
    <label className="space-y-1"><span className="text-mute">{label}</span><input className="inp" inputMode="decimal" placeholder={ph} value={v} onChange={(x) => on(x.target.value)} /></label>
  )
  const row = (label: string, v: string, cls = '') => <div className="flex justify-between py-1"><dt className="text-mute">{label}</dt><dd className={`tabular-nums ${cls}`}>{v}</dd></div>
  return (
    <div className="p-2 space-y-2 text-xs">
      <p className="text-mute">{displayName(symbol)} · fiyat {fmt(price)} · günlük ATR(14) {fmt(vol)}</p>
      {guard.tripped.length > 0 && <p className="p-2 rounded border border-down text-down">⛔ Devre kesici: {guard.tripped.join('; ')}. Yeni risk almadan önce ara verin.</p>}
      <div className="grid grid-cols-3 gap-2">
        {field('Sermaye (₺)', equity, setEquity, value ? fmt(value, 0) : '')}
        {field('İşlem riski %', risk, setRisk)}
        {field('Azami pay %', cap, setCap)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {field('Giriş fiyatı', entry, setEntry)}
        {field('Stop fiyatı', stop, setStop)}
      </div>
      <div className="flex items-center gap-1">
        <span className="text-mute">Stop önerisi:</span>
        <input className="inp w-12 h-7" inputMode="decimal" value={mult} aria-label="ATR çarpanı" onChange={(x) => setMult(x.target.value)} />
        <button className="btn h-7 border border-line" disabled={!vol || !(e > 0)} onClick={() => vol && setStop(String(+(e - num(mult) * vol).toFixed(2)))}>× ATR altı</button>
      </div>
      {!p ? <p className="text-mute">Giriş ve giriş fiyatının altında bir stop girin.</p> : (
        <>
          <dl className="divide-y divide-line">
            {row('Alınacak miktar', `${fmt(p.shares, 0)} adet`, 'font-semibold text-sm')}
            {row('Pozisyon tutarı', `${fmt(p.cost, 2)} (${fmt(p.share, 1)}% pay)`)}
            {row('Riske edilen tutar', `${fmt(p.risk, 2)} (hisse başı ${fmt(p.perShare)})`, 'text-down')}
            {p.targets.map((t, i) => row(`Hedef ${i + 1}R`, `${fmt(t)}  (+${fmt(p.shares * p.perShare * (i + 1), 2)})`, 'text-up'))}
          </dl>
          {p.note && <p className="text-mute">{p.note}.</p>}
          <div className="flex gap-1">
            <button className="btn border border-line" onClick={alarms}><BellPlus size={13} /> Stop ve hedef alarmı kur</button>
            <button className="btn border border-line" onClick={() => set({ txForm: { symbol, side: 'buy' } })}><Wallet size={13} /> Portföye ekle</button>
          </div>
          {msg && <p className="text-up">{msg}</p>}
        </>
      )}
      <section className="pt-2 border-t border-line space-y-2">
        <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide">Kelly ölçütü</h4>
        <div className="grid grid-cols-2 gap-2">{field('Kazanma oranı %', win, setWin)}{field('Ort. kazanç / kayıp', ratio, setRatio)}</div>
        <p className="text-mute">Yarım Kelly: işlem başına sermayenin <b className="text-txt">%{fmt(half, 1)}</b>’i. Strateji sekmesindeki test sonuçlarını girebilirsiniz.</p>
      </section>
      <p className="text-[10px] text-mute">Sermaye boş bırakılırsa portföy değeri ({fmt(value, 0)} ₺) kullanılır. Hesaplar bilgi amaçlıdır.</p>
    </div>
  )
}
