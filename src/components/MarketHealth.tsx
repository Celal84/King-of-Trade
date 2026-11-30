import { useEffect, useState } from 'react'
import { MarketRouter } from '../adapters/MarketRouter'
import { INDEX_LIST, INDEX_MEMBERS } from '../data/symbols'
import { getBreadth, indexHealth, type Breadth, type IndexHealth } from '../lib/breadth'
import { fmt } from '../lib/candles'

const date = (t: number) => new Date(t).toLocaleDateString('tr-TR')
const color = (s: number) => (s >= 55 ? 'text-up' : s >= 40 ? 'text-yellow-400' : 'text-down')

/** Piyasa sağlığı: genişlik puanı ile endekste dağıtım günleri ve takip günü. */
export default function MarketHealth() {
  const [group, setGroup] = useState('XU100')
  const [breadth, setBreadth] = useState<Breadth | null>(null)
  const [health, setHealth] = useState<IndexHealth | null | undefined>(null)
  useEffect(() => {
    let alive = true
    setBreadth(null)
    getBreadth([...INDEX_MEMBERS[group]].map((s) => s.replace(/\.IS$/, ''))).then((b) => alive && setBreadth(b)).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [group])
  useEffect(() => {
    MarketRouter.getCandles('XU100.IS', '1d').then((k) => setHealth(indexHealth(k)), () => setHealth(undefined))
  }, [])
  return (
    <div className="p-2 space-y-3 text-xs">
      <select className="inp h-7 text-xs" value={group} aria-label="Endeks" onChange={(e) => setGroup(e.target.value)}>
        {INDEX_LIST.map(([c, n]) => <option key={c} value={c}>{n} ({INDEX_MEMBERS[c].size})</option>)}
      </select>
      {!breadth ? <p className="text-mute">Yükleniyor…</p> : (
        <section>
          <div className="flex items-baseline gap-2"><span className={`text-3xl font-semibold tabular-nums ${color(breadth.score)}`}>{breadth.score}</span><span className="text-mute">/ 100 · {breadth.label} · {breadth.n} hisse</span></div>
          <div className="h-1.5 rounded bg-line my-2"><i className="block h-full rounded bg-acc" style={{ width: `${breadth.score}%` }} /></div>
          <dl className="divide-y divide-line">
            {breadth.parts.map((p) => <div key={p.name} className="flex py-1"><dt className="flex-1 text-mute">{p.name}</dt><dd className="w-20 text-right tabular-nums">{p.value}</dd><dd className="w-14 text-right tabular-nums text-mute">{fmt(p.points, 0)}/{p.max}</dd></div>)}
          </dl>
        </section>
      )}
      <section>
        <h4 className="font-semibold text-mute uppercase text-[10px] tracking-wide mb-1">BIST 100 · Dağıtım ve Takip Günleri</h4>
        {health === null ? <p className="text-mute">Yükleniyor…</p> : !health ? <p className="text-mute">Endeks verisi alınamadı.</p> : (
          <>
            <dl className="divide-y divide-line">
              <div className="flex justify-between py-1"><dt className="text-mute">Son 25 seansta dağıtım günü</dt><dd className={`tabular-nums font-semibold ${health.distribution.length >= 4 ? 'text-down' : ''}`}>{health.distribution.length}</dd></div>
              <div className="flex justify-between py-1"><dt className="text-mute">Risk düzeyi</dt><dd>{health.risk}</dd></div>
              <div className="flex justify-between py-1"><dt className="text-mute">Zirveden uzaklık (120 seans)</dt><dd className="tabular-nums">{fmt(health.drawdown, 1)}%</dd></div>
              <div className="flex justify-between py-1"><dt className="text-mute">Son dipten bu yana</dt><dd className="tabular-nums">{health.rallyDay}. seans</dd></div>
              <div className="flex justify-between py-1"><dt className="text-mute">Takip günü</dt><dd className={health.followThrough ? 'text-up' : 'text-mute'}>{health.followThrough ? `${date(health.followThrough.at)} (+${fmt(health.followThrough.change, 2)}%)` : 'Henüz yok'}</dd></div>
            </dl>
            {health.distribution.length > 0 && <p className="text-mute mt-1">Dağıtım günleri: {health.distribution.map((d) => `${date(d.at)} (${fmt(d.change, 1)}%)`).join(', ')}</p>}
          </>
        )}
      </section>
      <p className="text-[10px] text-mute">Dağıtım günü: hacim artarken endeksin en az %0,2 düşmesi. Takip günü: dipten sonraki 4. seans ve sonrasında, artan hacimle en az %1,25 yükseliş (O’Neil). Bilgi amaçlıdır.</p>
    </div>
  )
}
