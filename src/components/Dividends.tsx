import { useEffect, useState } from 'react'
import { getCorpActions, type CorpInfo } from '../lib/marketData'
import { fmt } from '../lib/candles'

/** Temettü ve sermaye artırımı geçmişi ile aracı kurum hedef fiyatı (kaynak: İş Yatırım). */
export default function Dividends({ symbol }: { symbol: string }) {
  const [info, setInfo] = useState<CorpInfo | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    setInfo(null)
    setErr(false)
    getCorpActions(symbol).then((d) => alive && setInfo(d), () => alive && setErr(true))
    return () => {
      alive = false
    }
  }, [symbol])
  if (err) return <p className="p-3 text-xs text-down">Temettü verisi alınamadı.</p>
  if (!info) return <p className="p-3 text-xs text-mute">Yükleniyor…</p>
  return (
    <div className="p-2 text-xs space-y-2">
      {info.target && <p className="p-2 rounded border border-line">İş Yatırım hedef fiyatı: <b className="tabular-nums">{fmt(info.target, 2)}</b>{info.advice ? ` · Öneri: ${info.advice}` : ''}</p>}
      {info.actions.length === 0 ? <p className="text-mute">Kayıtlı temettü veya sermaye artırımı yok.</p> : (
        <table className="w-full tabular-nums">
          <thead><tr className="text-mute text-[10px]"><th className="text-left font-normal py-1">Tarih</th><th className="text-right font-normal">Nakit % (brüt / net)</th><th className="text-right font-normal">Bedelsiz %</th><th className="text-right font-normal">Bedelli %</th></tr></thead>
          <tbody>
            {info.actions.map((a) => (
              <tr key={a.at + a.kind} className="border-t border-line/60" title={a.kind}>
                <td className="py-1">{new Date(a.at).toLocaleDateString('tr-TR')}</td>
                <td className="text-right">{a.cash ? `${fmt(a.cash, 2)} / ${fmt(a.cashNet, 2)}` : '—'}</td>
                <td className="text-right">{a.bonus ? fmt(a.bonus, 2) : '—'}</td>
                <td className="text-right">{a.rights ? fmt(a.rights, 2) : '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="text-[10px] text-mute">Oranlar ödenmiş sermayeye göredir (nakit % 100 = hisse başına 1 TL). Kaynak: İş Yatırım.</p>
    </div>
  )
}
