import { useEffect, useState } from 'react'
import { getCot, type CotRow } from '../lib/cot'
import { useApp } from '../store/app'
import { fmt } from '../lib/candles'

const k = (v: number) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v) / 1000, 1)}B`

/** Vadeli piyasalarda büyük spekülatörlerin pozisyonu (CFTC haftalık raporu) ve kalabalık pozisyon uyarıları. */
export default function Cot({ onPick }: { onPick?: () => void }) {
  const [rows, setRows] = useState<CotRow[] | null | undefined>(null)
  const setSymbol = useApp((s) => s.setSymbol)
  useEffect(() => {
    getCot().then(setRows, () => setRows(undefined))
  }, [])
  if (rows === null) return <p className="p-3 text-xs text-mute">Pozisyon raporu yükleniyor…</p>
  if (!rows) return <p className="p-3 text-xs text-down">Pozisyon raporu alınamadı.</p>
  const sorted = [...rows].sort((a, b) => Math.abs(b.index - 50) - Math.abs(a.index - 50))
  return (
    <div className="p-2 text-xs space-y-2">
      <p className="text-mute">Rapor tarihi: {rows[0] ? new Date(rows[0].date).toLocaleDateString('tr-TR') : '—'} (her cuma, salı günkü pozisyonlarla yayınlanır). En uç pozisyonlar üstte.</p>
      <ul className="divide-y divide-line">
        {sorted.map((r) => (
          <li key={r.name} className={`py-1.5 ${r.symbol ? 'cursor-pointer hover:bg-line/50' : ''}`} onClick={() => r.symbol && (setSymbol(r.symbol), onPick?.())}>
            <div className="flex items-center gap-2 tabular-nums">
              <b className="flex-1">{r.name}</b>
              <span className="text-mute">net {k(r.net)}</span>
              <span className={r.change >= 0 ? 'text-up' : 'text-down'}>{k(r.change)}</span>
              <span className="w-10 text-right font-semibold">{fmt(r.index, 0)}</span>
            </div>
            <div className="relative h-1.5 rounded bg-line my-1"><i className={`absolute top-0 h-full w-1.5 rounded ${r.index >= 90 || r.index <= 10 ? 'bg-down' : 'bg-acc'}`} style={{ left: `calc(${r.index}% - 3px)` }} /></div>
            <div className={`text-[10px] ${r.tone === 'up' ? 'text-up' : r.tone === 'down' ? 'text-down' : 'text-mute'}`}>{r.signal} · ticari taraf net {k(r.commercial)}</div>
          </li>
        ))}
      </ul>
      <p className="text-[10px] text-mute">Net: büyük spekülatörlerin (fonların) alım − satım sözleşmeleri, bin adet (B); yanındaki değer haftalık değişimdir. Sağdaki sayı COT endeksi: net pozisyonun son üç yıllık aralıktaki yeri (0 = en düşük, 100 = en yüksek). 90 üstü ve 10 altı “herkes aynı tarafta” demektir; fiyat beklenen yönde gitmeyi bırakırsa dönüş sert olabilir. Tek başına al/sat sinyali değildir. Kaynak: CFTC.</p>
    </div>
  )
}
