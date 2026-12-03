import { useMemo } from 'react'
import { LineChart, Pencil } from 'lucide-react'
import { useApp } from '../store/app'
import { usePortfolio } from '../store/portfolio'
import { equityOf, openRows } from '../lib/heat'
import { displayName } from '../data/symbols'
import { fmt } from '../lib/candles'

const day = (t: number) => new Date(t).toLocaleDateString('tr-TR')

/** İşlem günlüğü: açık pozisyonların tezi, stop/hedefi, R katı ve toplam açık risk; disiplin kuralları buradan ayarlanır. */
export default function Journal({ onPick }: { onPick?: () => void }) {
  const { txs, cash, rules, setRules } = usePortfolio()
  const { prices, set, setSymbol } = useApp()
  const rows = useMemo(() => openRows(txs, prices), [txs, prices])
  const equity = equityOf(rows, cash)
  const heat = equity > 0 ? (rows.reduce((a, r) => a + r.risk, 0) / equity) * 100 : 0
  const noStop = rows.filter((r) => !r.stop)
  const now = Date.now()
  return (
    <div className="p-2 space-y-2 text-xs">
      <div className={`p-2 rounded border ${heat > rules.heat ? 'border-down text-down' : 'border-line'}`}>
        <div className="flex justify-between"><span>Toplam açık risk</span><b className="tabular-nums">%{fmt(heat, 1)} / %{fmt(rules.heat, 1)}</b></div>
        <p className="text-mute text-[11px]">Tüm pozisyonlar stop olursa sermayeden gidecek pay.{noStop.length > 0 && ` Stopu olmayan ${noStop.length} pozisyon hesaba katılmadı: ${noStop.map((r) => displayName(r.symbol)).join(', ')}.`}</p>
      </div>
      <details className="text-mute">
        <summary className="cursor-pointer">Disiplin kuralları: işlem riski %{rules.risk} · açık risk %{rules.heat} · pozisyon payı %{rules.share}</summary>
        <div className="flex items-center gap-2 pt-1 flex-wrap">
          {([['risk', 'İşlem başına risk %'], ['heat', 'Toplam açık risk %'], ['share', 'Azami pozisyon payı %']] as const).map(([k, l]) => (
            <label key={k} className="flex items-center gap-1">{l}<input className="inp h-6 w-14 text-xs" type="number" min="0" step="0.5" value={rules[k]} onChange={(e) => setRules({ [k]: Math.max(0, +e.target.value) })} /></label>
          ))}
        </div>
        <p className="pt-1 text-[11px]">Yeni alış girerken bu kurallar ve devre kesici kontrol edilir; uyarıya rağmen kaydedilen işlemler işaretlenir.</p>
      </details>
      {rows.length === 0 && <p className="text-mute p-2">Açık pozisyon yok. Alış eklerken stop, hedef ve gerekçe girerseniz burada izlenir.</p>}
      <ul className="divide-y divide-line">
        {rows.map((r) => {
          const due = r.review !== undefined && r.review <= now
          return (
            <li key={r.symbol} className="py-2 space-y-0.5">
              <div className="flex items-center gap-2">
                <b className="text-sm">{displayName(r.symbol)}</b>
                {r.setup && <span className="px-1.5 rounded bg-line text-[10px]">{r.setup}</span>}
                {r.r !== undefined && <span className={`tabular-nums ${r.r >= 0 ? 'text-up' : 'text-down'}`}>{r.r >= 0 ? '+' : ''}{fmt(r.r, 2)}R</span>}
                <span className="ml-auto flex gap-2">
                  <button aria-label="Grafiği aç" onClick={() => (setSymbol(r.symbol), onPick?.())}><LineChart size={13} /></button>
                  <button aria-label="Planı düzenle" onClick={() => set({ txForm: { id: r.txId, symbol: r.symbol } })}><Pencil size={13} /></button>
                </span>
              </div>
              <div className="tabular-nums text-mute">Maliyet {fmt(r.avg)} · Fiyat {fmt(r.price)} · Stop {r.stop ? <span className="text-down">{fmt(r.stop)}</span> : <span className="text-down">yok</span>} · Hedef {r.target ? <span className="text-up">{fmt(r.target)}</span> : '—'}</div>
              {r.reason && <p>{r.reason}</p>}
              {r.stop !== undefined && r.price <= r.stop && <p className="text-down">Fiyat stopun altında: plan satışı gerektiriyor.</p>}
              {r.review !== undefined && <p className={due ? 'text-down' : 'text-mute'}>{due ? 'Gözden geçirme zamanı geldi' : 'Gözden geçirme'}: {day(r.review)}</p>}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
