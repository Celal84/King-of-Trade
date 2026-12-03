import { useState } from 'react'
import { Play } from 'lucide-react'
import { useApp } from '../store/app'
import { INDEX_MEMBERS, displayName } from '../data/symbols'
import { SECTORS } from '../lib/posture'
import { scanPairs, type PairRow } from '../lib/pairs'
import { fmt } from '../lib/candles'

/** Çift işlem taraması: aynı sektörde birlikte hareket eden ama aralarındaki fiyat makası açılmış hisseler. */
export default function PairScreener({ onPick }: { onPick?: () => void }) {
  const setSymbol = useApp((s) => s.setSymbol)
  const [sector, setSector] = useState('XBANK')
  const [rows, setRows] = useState<PairRow[] | null>(null)
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const run = () => {
    setBusy(true)
    setRows(null)
    scanPairs([...(INDEX_MEMBERS[sector] ?? [])], (d, t) => setProgress(`Günlük mumlar alınıyor ${d}/${t}`)).then(setRows, () => setProgress('Tarama yapılamadı.')).finally(() => setBusy(false))
  }
  const open = (s: string) => (setSymbol(s), onPick?.())
  return (
    <div className="flex flex-col min-h-0 h-full text-xs">
      <div className="p-2 space-y-1.5 border-b border-line shrink-0">
        <div className="flex gap-1">
          <select className="inp h-7 text-xs flex-1" value={sector} aria-label="Sektör" onChange={(e) => setSector(e.target.value)}>
            {SECTORS.map(([c, n]) => <option key={c} value={c}>{n} ({INDEX_MEMBERS[c].size})</option>)}
          </select>
          <button className="btn h-7 bg-acc text-white px-3" disabled={busy} onClick={run}><Play size={13} /> Tara</button>
        </div>
        <p className="text-mute">{busy ? progress : rows ? `${rows.length} çift bulundu` : progress || 'Son 120 günde getirileri birlikte hareket eden (ilişki ≥ 0,70) ve aralarındaki fiyat makası ortalamadan en az 1,5 standart sapma açılmış çiftleri bulur.'}</p>
      </div>
      <ul className="overflow-y-auto flex-1 divide-y divide-line/60">
        {rows?.length === 0 && <li className="p-3 text-mute">Bu sektörde şu an makası açılmış çift yok.</li>}
        {rows?.map((r) => {
          const [rich, cheap] = r.z > 0 ? [r.a, r.b] : [r.b, r.a]
          return (
            <li key={r.a + r.b} className="px-2 py-1.5">
              <div className="flex items-center gap-2 tabular-nums">
                <span className="flex-1"><button className="font-semibold text-up" onClick={() => open(cheap)}>{displayName(cheap)}</button> <span className="text-mute">ucuz /</span> <button className="font-semibold text-down" onClick={() => open(rich)}>{displayName(rich)}</button> <span className="text-mute">pahalı</span></span>
                <span className={`font-semibold ${Math.abs(r.z) >= 2 ? 'text-txt' : 'text-mute'}`}>z {fmt(Math.abs(r.z), 2)}</span>
              </div>
              <div className="text-[10px] text-mute tabular-nums">İlişki {fmt(r.corr, 2)} · oran {fmt(r.beta, 2)} · {r.halfLife ? `ortalamaya dönüş yarı ömrü ≈ ${fmt(r.halfLife, 0)} gün` : 'ortalamaya dönüş belirtisi zayıf'}</div>
            </li>
          )
        })}
        {rows && rows.length > 0 && <li className="p-2 text-[10px] text-mute">z: makasın ortalamadan kaç standart sapma uzaklaştığı; 2 ve üstü belirgin sayılır. BIST’te açığa satış sınırlı olduğundan pratik kullanım, pahalı kalanı azaltıp ucuz kalana geçmek veya yalnızca ucuz kalanı izlemektir. İlişki bozulabilir; bilgi amaçlıdır.</li>}
      </ul>
    </div>
  )
}
