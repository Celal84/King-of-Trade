import { useState } from 'react'
import { useApp } from '../store/app'
import { usePortfolio } from '../store/portfolio'
import { useAlerts } from '../store/alerts'
import { plan } from '../lib/risk'
import { equityOf, openRows } from '../lib/heat'
import { fmt } from '../lib/candles'

/** Tarama sonucundan işlem planı: giriş, stop, 2R hedef, disiplin kurallarına göre miktar; alarm ve portföye ekleme. */
export default function TradePlan({ code, entry, stop, setup }: { code: string; entry: number; stop: number; setup: string }) {
  const [msg, setMsg] = useState('')
  const { txs, cash, rules } = usePortfolio.getState()
  const equity = equityOf(openRows(txs, useApp.getState().prices), cash)
  const p = plan({ equity, riskPct: rules.risk, entry, stop, maxSharePct: rules.share })
  const target = +(entry + 2 * (entry - stop)).toFixed(2)
  const alarm = () => {
    useAlerts.getState().add({ symbol: `${code}.IS`, tf: '1d', op: 'AND', conds: [{ kind: 'price_above', value: entry }], notify: { app: true, tg: true }, message: `${code} giriş seviyesi ${fmt(entry)}` })
    setMsg('Giriş alarmı kuruldu')
  }
  return (
    <div className="mt-1 p-2 rounded bg-line/40 space-y-1 cursor-default" onClick={(e) => e.stopPropagation()}>
      <div className="tabular-nums">Giriş <b>{fmt(entry)}</b> · Stop <b className="text-down">{fmt(stop)}</b> ({fmt((1 - stop / entry) * 100, 1)}%) · Hedef 2R <b className="text-up">{fmt(target)}</b></div>
      <div className="text-mute">{p ? `Miktar ${fmt(p.shares, 0)} adet · tutar ${fmt(p.cost, 0)} ₺ · risk ${fmt(p.risk, 0)} ₺${p.note ? ` · ${p.note}` : ''}` : equity > 0 ? 'Miktar hesaplanamadı.' : 'Miktar için Portföy sekmesinde nakit veya pozisyon girin.'}</div>
      <div className="flex gap-1">
        <button className="btn h-7 border border-line" onClick={alarm}>Giriş alarmı kur</button>
        <button className="btn h-7 border border-line" onClick={() => useApp.getState().set({ txForm: { symbol: `${code}.IS`, side: 'buy', price: entry, stop, target, setup } })}>Portföye ekle</button>
      </div>
      {msg && <p className="text-up">{msg}</p>}
    </div>
  )
}
