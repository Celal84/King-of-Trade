import { useState } from 'react'
import Modal from './Modal'
import { TIMEFRAMES } from '../types'
import type { DrawingInfo } from './DrawingMenu'

export interface DrawingDetail { points: { timestamp: number; value: number }[]; text?: string; tfs?: string[] }
export interface DrawingEdit {
  detail: () => DrawingDetail
  style: (p: { color?: string; size?: number; dashed?: boolean }) => void
  setPoints: (p: DrawingDetail['points']) => void
  setText: (t: string) => void
  setTfs: (t: string[] | undefined) => void
  makeDefault: () => void
}
type Tab = 'style' | 'text' | 'coords' | 'vis'
const dateInput = (t: number) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

/** Çizim ayarları: Stil, Metin (metinli araçlarda), Koordinatlar ve Görünürlük sekmeleri. */
export default function DrawingSettings({ info, edit, onClose }: { info: DrawingInfo; edit: DrawingEdit; onClose: () => void }) {
  const [detail, setDetail] = useState(edit.detail)
  const hasText = detail.text !== undefined
  const tabs: [Tab, string][] = [['style', 'Stil'], ...(hasText ? [['text', 'Metin'] as [Tab, string]] : []), ['coords', 'Koordinatlar'], ['vis', 'Görünürlük']]
  const [tab, setTab] = useState<Tab>('style')
  const [msg, setMsg] = useState('')
  const refresh = () => setDetail(edit.detail())
  const point = (i: number, p: Partial<DrawingDetail['points'][number]>) => {
    const next = detail.points.map((x, j) => (j === i ? { ...x, ...p } : x))
    if (next.every((x) => isFinite(x.value) && isFinite(x.timestamp))) edit.setPoints(next)
    refresh()
  }
  const tfs = detail.tfs ?? TIMEFRAMES
  const toggleTf = (t: string) => {
    const next = TIMEFRAMES.filter((x) => (x === t ? !tfs.includes(x) : tfs.includes(x)))
    edit.setTfs(next.length === TIMEFRAMES.length ? undefined : next)
    refresh()
  }
  return (
    <Modal title={`${info.label} — Ayarlar`} onClose={onClose}>
      <div className="text-xs">
        <div className="flex border-b border-line mb-3">{tabs.map(([k, l]) => <button key={k} className={`tab flex-1 ${tab === k ? 'tab-on' : ''}`} onClick={() => setTab(k)}>{l}</button>)}</div>
        <div className="space-y-2 min-h-[150px]">
          {tab === 'style' && (
            <>
              <label className="flex items-center gap-2"><span className="flex-1">Renk</span><input type="color" className="w-9 h-7 bg-transparent" value={info.color} onChange={(e) => edit.style({ color: e.target.value })} /></label>
              <label className="flex items-center gap-2"><span className="flex-1">Kalınlık</span>
                <select className="inp w-24" value={info.size} onChange={(e) => edit.style({ size: +e.target.value })}>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}px</option>)}</select>
              </label>
              <label className="flex items-center gap-2"><span className="flex-1">Çizgi stili</span>
                <select className="inp w-24" value={info.dashed ? '1' : '0'} onChange={(e) => edit.style({ dashed: e.target.value === '1' })}><option value="0">Düz</option><option value="1">Kesikli</option></select>
              </label>
              <button className="btn border border-line" onClick={() => (edit.makeDefault(), setMsg('Yeni çizimler bu renk ve kalınlıkla başlayacak'))}>Bu stili varsayılan yap</button>
              {msg && <p className="text-up">{msg}</p>}
            </>
          )}
          {tab === 'text' && <textarea className="inp h-24 py-1" defaultValue={detail.text} aria-label="Metin" onBlur={(e) => (edit.setText(e.target.value), refresh())} />}
          {tab === 'coords' && detail.points.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-mute w-14">Nokta {i + 1}</span>
              <input className="inp w-28" type="number" step="any" defaultValue={+p.value.toPrecision(8)} aria-label={`Nokta ${i + 1} fiyat`} onBlur={(e) => point(i, { value: parseFloat(e.target.value) })} />
              <input className="inp flex-1" type="datetime-local" defaultValue={dateInput(p.timestamp)} aria-label={`Nokta ${i + 1} tarih`} onBlur={(e) => point(i, { timestamp: new Date(e.target.value).getTime() })} />
            </div>
          ))}
          {tab === 'vis' && (
            <>
              <p className="text-mute">Çizim yalnızca işaretli zaman dilimlerinde gösterilir.</p>
              <div className="grid grid-cols-5 gap-1">{TIMEFRAMES.map((t) => <label key={t} className="flex items-center gap-1"><input type="checkbox" checked={tfs.includes(t)} onChange={() => toggleTf(t)} /> {t}</label>)}</div>
            </>
          )}
        </div>
        <div className="flex justify-end mt-4 pt-3 border-t border-line"><button className="btn bg-acc text-white px-4" onClick={onClose}>Tamam</button></div>
      </div>
    </Modal>
  )
}
