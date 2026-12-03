import { useState } from 'react'
import { Play } from 'lucide-react'
import { useApp } from '../store/app'
import { INDEX_LIST, INDEX_MEMBERS } from '../data/symbols'
import { SETUP_INFO, scanSetup, type SetupKind, type SetupRow } from '../lib/setups'
import TradePlan from './TradePlan'
import { fmt } from '../lib/candles'

const KINDS = Object.keys(SETUP_INFO) as SetupKind[]

/** Hazır strateji taramaları: momentum patlaması, satış tükenişi, bilanço sonrası güç, aşırı uzama uyarısı ve CANSLIM. */
export default function SetupScreener({ onPick }: { onPick?: () => void }) {
  const setSymbol = useApp((s) => s.setSymbol)
  const [kind, setKind] = useState<SetupKind>('burst')
  const [group, setGroup] = useState('ALL')
  const [rows, setRows] = useState<SetupRow[] | null>(null)
  const [progress, setProgress] = useState('')
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const info = SETUP_INFO[kind]
  const run = () => {
    setBusy(true)
    setRows(null)
    setOpen(null)
    scanSetup(kind, group === 'ALL' ? null : [...INDEX_MEMBERS[group]].map((s) => s.replace(/\.IS$/, '')), setProgress).then(setRows, () => setProgress('Tarama yapılamadı.')).finally(() => setBusy(false))
  }
  return (
    <div className="flex flex-col min-h-0 h-full text-xs">
      <div className="p-2 space-y-1.5 border-b border-line shrink-0">
        <div className="flex gap-1">
          <select className="inp h-7 text-xs flex-1" value={kind} aria-label="Kurulum" onChange={(e) => (setKind(e.target.value as SetupKind), setRows(null), setProgress(''))}>
            {KINDS.map((k) => <option key={k} value={k}>{SETUP_INFO[k].label}</option>)}
          </select>
          <select className="inp h-7 text-xs w-28" value={group} aria-label="Endeks" onChange={(e) => setGroup(e.target.value)}>
            <option value="ALL">Tüm BIST</option>
            {INDEX_LIST.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
          </select>
          <button className="btn h-7 bg-acc text-white px-3" disabled={busy} onClick={run}><Play size={13} /> Tara</button>
        </div>
        <p className="text-mute">{busy ? progress : rows ? `${rows.length} aday bulundu` : progress || info.help}</p>
      </div>
      <ul className="overflow-y-auto flex-1 divide-y divide-line/60">
        {rows?.length === 0 && <li className="p-3 text-mute">Bugün bu kuruluma uyan hisse yok. {info.help}</li>}
        {rows?.map((r) => (
          <li key={r.code} className="px-2 py-1.5 cursor-pointer hover:bg-line/50" onClick={() => (setSymbol(`${r.code}.IS`), onPick?.())}>
            <div className="flex items-center gap-2 tabular-nums">
              <b className="flex-1">{r.code}</b><span>{fmt(r.price)}</span>
              <span className={`w-14 text-right ${r.change >= 0 ? 'text-up' : 'text-down'}`}>{r.change >= 0 ? '+' : ''}{fmt(r.change, 2)}%</span>
              <span className="w-16 text-right font-semibold">{r.grade ? `${r.grade} · ` : ''}{r.score}</span>
            </div>
            <div className="flex flex-wrap gap-x-2 text-[10px] text-mute">
              {r.notes.map((n) => <span key={n}>{n}</span>)}
              {r.entry !== undefined && r.stop !== undefined && r.stop < r.entry && <button className="underline text-acc ml-auto" onClick={(e) => (e.stopPropagation(), setOpen(open === r.code ? null : r.code))}>İşlem planı</button>}
            </div>
            {open === r.code && r.entry !== undefined && r.stop !== undefined && <TradePlan code={r.code} entry={r.entry} stop={r.stop} setup={info.setup} />}
          </li>
        ))}
        {rows && rows.length > 0 && <li className="p-2 text-[10px] text-mute">{info.help} Puan 0–100. Veriler gecikmeli olabilir; bilgi amaçlıdır, yatırım tavsiyesi değildir.</li>}
      </ul>
    </div>
  )
}
