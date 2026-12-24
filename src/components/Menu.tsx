import { useRef, useState, type ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

/** Düğmeye basınca açılan menü. İçerik, kapatma işlevini alır. */
export default function Menu({ icon: I, label, up, side, on, children }: { icon: LucideIcon; label: string; up?: boolean; side?: boolean; on?: boolean; children: (close: () => void) => ReactNode }) {
  const btn = useRef<HTMLButtonElement>(null)
  const [at, setAt] = useState<DOMRect | null>(null)
  const close = () => setAt(null)
  return (
    <>
      <button ref={btn} className={`btn ${at || on ? 'btn-on' : ''}`} title={label} aria-label={label} aria-expanded={!!at} onClick={() => setAt(at ? null : btn.current!.getBoundingClientRect())}><I size={16} /></button>
      {at && (
        <>
          <div className="fixed inset-0 z-40" onClick={close} />
          <div className="fixed z-50 w-64 max-w-[calc(100vw-16px)] max-h-[75vh] overflow-y-auto bg-panel border border-line rounded-xl shadow-2xl py-1.5"
            style={side ? { left: at.right + 6, top: Math.min(at.top, window.innerHeight - 190) } : { right: Math.max(8, Math.min(window.innerWidth - at.right, window.innerWidth - 264)), ...(up ? { bottom: window.innerHeight - at.top + 6 } : { top: at.bottom + 6 }) }}>{children(close)}</div>
        </>
      )}
    </>
  )
}
export const MenuTitle = ({ children }: { children: ReactNode }) => <div className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wide text-mute">{children}</div>
export const MenuRow = ({ icon: I, on, danger, onClick, children }: { icon: LucideIcon; on?: boolean; danger?: boolean; onClick: () => void; children: ReactNode }) => (
  <button className={`menu-row ${on ? 'text-[#7ea0ff]' : danger ? 'text-down' : ''}`} onClick={onClick}><I size={16} className={on || danger ? '' : 'text-mute'} /><span className="flex-1">{children}</span>{on && '✓'}</button>
)
