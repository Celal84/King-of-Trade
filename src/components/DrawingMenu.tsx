import { useState } from 'react'
import { BellPlus, Copy, Eye, EyeOff, Layers, Lock, LockOpen, ArrowLeftToLine, ArrowRightToLine, MoreHorizontal, MoveDown, MoveUp, Settings, Trash2, X } from 'lucide-react'
import Modal from './Modal'
import DrawingSettings, { type DrawingEdit } from './DrawingSettings'

export interface DrawingInfo { id: string; label: string; locked: boolean; hidden: boolean; color: string; size: number; dashed: boolean; /** Yalnızca trend çizgisinde: sola/sağa uzatma durumu. */ ext?: { l: boolean; r: boolean } }
export interface DrawingOps {
  style: (p: { color?: string; size?: number; dashed?: boolean }) => void
  remove: (id?: string) => void
  extend: (side: 'l' | 'r') => void
  clone: () => void
  toggleLock: (id?: string) => void
  toggleHidden: (id?: string) => void
  order: (front: boolean) => void
  /** Çizginin şu anki seviyesine fiyat alarmı kurar; kurulamazsa nedenini döndürür. */
  alarm: () => string
  list: () => DrawingInfo[]
}

/** Seçili çizimin araç çubuğu; sağdaki üç nokta ayrıntılı menüyü açar. */
export default function DrawingMenu({ info, ops, edit, onClose }: { info: DrawingInfo; ops: DrawingOps; edit: DrawingEdit; onClose: () => void }) {
  const [sheet, setSheet] = useState(false)
  const [settings, setSettings] = useState(false)
  const [tree, setTree] = useState(false)
  const [msg, setMsg] = useState('')
  const act = (fn: () => void, close = true) => () => (fn(), close && setSheet(false))
  const item = (I: typeof Copy, label: string, fn: () => void, cls = '') => (
    <li><button className={`flex items-center gap-3 w-full px-4 py-2.5 hover:bg-line text-left ${cls}`} onClick={fn}><I size={16} /> {label}</button></li>
  )
  const styleRow = (
    <>
      <input type="color" className="w-7 h-7 bg-transparent shrink-0" value={info.color} aria-label="Çizim rengi" onChange={(e) => ops.style({ color: e.target.value })} />
      <button className="btn px-1.5" title="Çizgi kalınlığı" onClick={() => ops.style({ size: (info.size % 4) + 1 })}>{info.size}px</button>
      <button className="btn px-1.5" title="Düz / kesikli" aria-label="Çizgi stili" onClick={() => ops.style({ dashed: !info.dashed })}>{info.dashed ? '┄' : '—'}</button>
    </>
  )
  return (
    <>
      <div className="absolute top-1 left-1/2 -translate-x-1/2 z-30 flex items-center gap-0.5 px-1 h-9 rounded-lg bg-panel border border-line shadow-xl" onClick={(e) => e.stopPropagation()}>
        {styleRow}
        {info.ext && <button className={`btn px-1.5 ${info.ext.l ? 'btn-on' : ''}`} aria-label="Sola uzat" title="Sola uzat" onClick={() => ops.extend('l')}><ArrowLeftToLine size={15} /></button>}
        {info.ext && <button className={`btn px-1.5 ${info.ext.r ? 'btn-on' : ''}`} aria-label="Sağa uzat" title="Sağa uzat" onClick={() => ops.extend('r')}><ArrowRightToLine size={15} /></button>}
        <button className="btn px-1.5" aria-label="Çizim ayarları" title="Ayarlar" onClick={() => setSettings(true)}><Settings size={15} /></button>
        <button className="btn px-1.5" aria-label={info.locked ? 'Kilidi aç' : 'Kilitle'} title={info.locked ? 'Kilidi aç' : 'Kilitle'} onClick={() => ops.toggleLock()}>{info.locked ? <Lock size={15} /> : <LockOpen size={15} />}</button>
        <button className="btn px-1.5 text-down" aria-label="Çizimi kaldır" onClick={() => ops.remove()}><Trash2 size={15} /></button>
        <button className="btn px-1.5" aria-label="Çizim menüsü" onClick={() => setSheet(true)}><MoreHorizontal size={16} /></button>
      </div>
      {msg && <div className="absolute top-11 left-1/2 -translate-x-1/2 z-30 px-2 py-1 rounded bg-panel border border-line text-xs">{msg}</div>}
      {sheet && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={() => setSheet(false)}>
          <ul className="w-full max-w-sm bg-panel border border-line rounded-t-2xl sm:rounded-2xl py-2 text-sm max-h-[85vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <li className="flex items-center px-4 pb-1 text-xs text-mute"><span className="flex-1">{info.label}</span><button onClick={() => setSheet(false)} aria-label="Menüyü kapat"><X size={15} /></button></li>
            {item(BellPlus, `${info.label} için alarm ekle`, () => (setMsg(ops.alarm()), setSheet(false), setTimeout(() => setMsg(''), 4000)))}
            {item(Settings, 'Ayarlar…', () => (setSheet(false), setSettings(true)))}
            <li className="border-t border-line my-1" />
            <li className="flex items-center gap-2 px-4 py-1.5"><span className="flex-1 text-mute text-xs">Renk, kalınlık ve stil</span>{styleRow}</li>
            {info.ext && item(ArrowLeftToLine, info.ext.l ? 'Sola uzatmayı kaldır' : 'Sola uzat', act(() => ops.extend('l')))}
            {info.ext && item(ArrowRightToLine, info.ext.r ? 'Sağa uzatmayı kaldır' : 'Sağa uzat', act(() => ops.extend('r')))}
            {item(MoveUp, 'Öne getir', act(() => ops.order(true)))}
            {item(MoveDown, 'Arkaya gönder', act(() => ops.order(false)))}
            {item(Layers, 'Nesne ağacı…', () => (setSheet(false), setTree(true)))}
            <li className="border-t border-line my-1" />
            {item(Copy, 'Klonla', act(ops.clone))}
            {item(info.locked ? LockOpen : Lock, info.locked ? 'Kilidi aç' : 'Kilitle', act(() => ops.toggleLock()))}
            {item(EyeOff, 'Gizle', act(() => (ops.toggleHidden(), onClose())))}
            {item(Trash2, 'Kaldır', act(() => ops.remove()), 'text-down')}
          </ul>
        </div>
      )}
      {tree && <ObjectTree ops={ops} onClose={() => setTree(false)} />}
      {settings && <DrawingSettings info={info} edit={edit} onClose={() => setSettings(false)} />}
    </>
  )
}

/** Nesne ağacı: bu grafikteki tüm çizimler; göster/gizle, kilitle ve sil. */
export function ObjectTree({ ops, onClose }: { ops: DrawingOps; onClose: () => void }) {
  const [, refresh] = useState(0)
  const rows = ops.list()
  const run = (fn: () => void) => () => (fn(), refresh((n) => n + 1))
  return (
    <Modal title={`Nesne ağacı (${rows.length})`} onClose={onClose}>
      <ul className="divide-y divide-line text-xs">
        {rows.length === 0 && <li className="py-2 text-mute">Bu grafikte çizim yok.</li>}
        {rows.map((r, i) => (
          <li key={r.id} className="flex items-center gap-2 py-1.5">
            <i className="w-3 h-3 rounded-full shrink-0" style={{ background: r.color }} />
            <span className={`flex-1 ${r.hidden ? 'text-mute line-through' : ''}`}>{i + 1}. {r.label}</span>
            <button aria-label={r.hidden ? 'Göster' : 'Gizle'} onClick={run(() => ops.toggleHidden(r.id))}>{r.hidden ? <EyeOff size={14} className="text-mute" /> : <Eye size={14} />}</button>
            <button aria-label={r.locked ? 'Kilidi aç' : 'Kilitle'} onClick={run(() => ops.toggleLock(r.id))}>{r.locked ? <Lock size={14} /> : <LockOpen size={14} className="text-mute" />}</button>
            <button aria-label="Sil" onClick={run(() => ops.remove(r.id))}><Trash2 size={14} className="text-down" /></button>
          </li>
        ))}
      </ul>
    </Modal>
  )
}
