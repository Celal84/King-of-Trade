import { useState } from 'react'
import { Play } from 'lucide-react'
import { useApp } from '../store/app'
import { INDEX_LIST, INDEX_MEMBERS } from '../data/symbols'
import { scanVcp, type VcpRow } from '../lib/vcp'
import { fmt } from '../lib/candles'
import { plan } from '../lib/risk'
import { equityOf, openRows } from '../lib/heat'
import { usePortfolio } from '../store/portfolio'
import { useAlerts } from '../store/alerts'

/** Minervini VCP taraması: yükseliş trendinde, geri çekilmeleri daralan ve kırılım noktasına yakın hisseler. */
export default function VcpScreener({ onPick }: { onPick?: () => void }) {
  const setSymbol = useApp((s) => s.setSymbol)
  const [open, setOpen] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  /** Kırılım planı: giriş pivotun hemen üstü, stop son daralmanın dibi (en çok %8 aşağıda), miktar disiplin kurallarından. */
  const planOf = (r: VcpRow) => {
    const { txs, cash, rules } = usePortfolio.getState()
    const entry = +(r.pivot * 1.002).toFixed(2)
    const stop = +(entry * (1 - Math.min(8, Math.max(3, r.pulls[r.pulls.length - 1] ?? 8)) / 100)).toFixed(2)
    const equity = equityOf(openRows(txs, useApp.getState().prices), cash)
    return { entry, stop, equity, p: plan({ equity, riskPct: rules.risk, entry, stop, maxSharePct: rules.share }) }
  }
  const alarm = (r: VcpRow, entry: number) => {
    useAlerts.getState().add({ symbol: `${r.code}.IS`, tf: '1d', op: 'AND', conds: [{ kind: 'price_above', value: entry }], notify: { app: true, tg: true }, message: `${r.code} pivot kırılımı ${fmt(entry)}` })
    setMsg(`${r.code}: kırılım alarmı kuruldu`)
  }
  const [group, setGroup] = useState('XU100')
  const [rows, setRows] = useState<VcpRow[] | null>(null)
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const run = () => {
    setBusy(true)
    setRows(null)
    setProgress('Trend şablonu taranıyor…')
    scanVcp([...INDEX_MEMBERS[group]].map((s) => s.replace(/\.IS$/, '')), (d, t) => setProgress(`Günlük mumlar inceleniyor ${d}/${t}`))
      .then(setRows, () => setProgress('Tarama yapılamadı.')).finally(() => setBusy(false))
  }
  return (
    <div className="flex flex-col min-h-0 h-full text-xs">
      <div className="p-2 space-y-1.5 border-b border-line shrink-0">
        <div className="flex gap-1">
          <select className="inp h-7 text-xs" value={group} aria-label="Endeks" onChange={(e) => setGroup(e.target.value)}>
            {INDEX_LIST.map(([c, n]) => <option key={c} value={c}>{n} ({INDEX_MEMBERS[c].size})</option>)}
          </select>
          <button className="btn h-7 bg-acc text-white px-3" disabled={busy} onClick={run}><Play size={13} /> Tara</button>
        </div>
        <p className="text-mute">{busy || !rows ? progress || 'Fiyat 50 > 150 > 200 günlük ortalama sıralamasında, geri çekilmeleri giderek daralan ve son tepeye (pivot) yakın hisseleri bulur.' : `${rows.length} aday bulundu`}</p>
      </div>
      <ul className="overflow-y-auto flex-1 divide-y divide-line/60">
        {rows?.length === 0 && <li className="p-3 text-mute">Bu endekste şu an koşulları sağlayan hisse yok.</li>}
        {rows?.map((r) => (
          <li key={r.code} className="px-2 py-1.5 cursor-pointer hover:bg-line/50" onClick={() => (setSymbol(`${r.code}.IS`), onPick?.())}>
            <div className="flex items-center gap-2 tabular-nums">
              <b className="flex-1">{r.code}</b><span>{fmt(r.price)}</span>
              <span className="w-24 text-right">pivot {fmt(r.pivot)}</span>
              <span className={`w-12 text-right ${r.toPivot >= 0 ? 'text-mute' : 'text-up'}`}>{r.toPivot >= 0 ? `%${fmt(r.toPivot, 1)}` : 'kırdı'}</span>
            </div>
            <div className="flex gap-2 text-[10px] text-mute tabular-nums">
              <span>Daralma: {r.pulls.map((p) => `%${fmt(p, 0)}`).join(' → ')}</span>
              <span>Hacim {fmt(r.volRatio, 2)}×</span><span>Yıllık {r.perfY >= 0 ? '+' : ''}{fmt(r.perfY, 0)}%</span><span className="ml-auto">Puan {r.score}</span>
              <button className="underline text-acc" onClick={(e) => (e.stopPropagation(), setMsg(''), setOpen(open === r.code ? null : r.code))}>İşlem planı</button>
            </div>
            {open === r.code && (() => {
              const { entry, stop, equity, p } = planOf(r)
              return (
                <div className="mt-1 p-2 rounded bg-line/40 space-y-1 cursor-default" onClick={(e) => e.stopPropagation()}>
                  <div className="tabular-nums">Giriş <b>{fmt(entry)}</b> · Stop <b className="text-down">{fmt(stop)}</b> ({fmt((1 - stop / entry) * 100, 1)}%) · Hedef 2R <b className="text-up">{fmt(entry + 2 * (entry - stop))}</b></div>
                  <div className="text-mute">{p ? `Miktar ${fmt(p.shares, 0)} adet · tutar ${fmt(p.cost, 0)} ₺ · risk ${fmt(p.risk, 0)} ₺${p.note ? ` · ${p.note}` : ''}` : equity > 0 ? 'Miktar hesaplanamadı.' : 'Miktar için Portföy sekmesinde nakit veya pozisyon girin.'}</div>
                  <div className="flex gap-1">
                    <button className="btn h-7 border border-line" onClick={() => alarm(r, entry)}>Kırılım alarmı kur</button>
                    <button className="btn h-7 border border-line" onClick={() => useApp.getState().set({ txForm: { symbol: `${r.code}.IS`, side: 'buy', price: entry, stop, target: +(entry + 2 * (entry - stop)).toFixed(2), setup: 'VCP' } })}>Portföye ekle</button>
                  </div>
                  {msg && <p className="text-up">{msg}</p>}
                </div>
              )
            })()}
          </li>
        ))}
        {rows && rows.length > 0 && <li className="p-2 text-[10px] text-mute">Pivot: tabandaki son tepe; üstünde hacimli kapanış kırılım sayılır. Hacim oranı son 10 günün 50 güne oranıdır (düşük olması olumlu). Bilgi amaçlıdır.</li>}
      </ul>
    </div>
  )
}
