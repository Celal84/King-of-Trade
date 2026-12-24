import { useRef, useState } from 'react'
import { usePortfolio } from '../store/portfolio'
import { collect, write } from '../lib/sync'
import { fromCsv, toCsv } from '../lib/csv'
import { shareFile } from '../lib/file'

const today = () => new Date().toISOString().slice(0, 10)

/** Verileri dosya olarak saklama ve işlem listesi (CSV) alma/verme. */
export default function FileBackup() {
  const { txs, addTxs } = usePortfolio()
  const [msg, setMsg] = useState('')
  const pick = useRef<HTMLInputElement>(null)
  const save = (name: string, text: string, type: string) => shareFile(name, text, type).then((r) => setMsg(r === 'copied' ? 'Dosya kaydedilemedi; içerik panoya kopyalandı' : r === 'saved' ? `${name} hazır` : ''), () => setMsg('Dosya oluşturulamadı'))
  const load = async (f: File) => {
    const text = await f.text()
    if (/^\s*\{/.test(text)) {
      const b = JSON.parse(text) as Partial<ReturnType<typeof collect>> & { kot?: number }
      if (b.kot !== 1 || !b.app || !b.ls || !Array.isArray(b.tg)) return setMsg('Bu dosya King of Trade yedeği değil')
      if (!Object.keys(b.ls).every((k) => k.startsWith('kot:'))) return setMsg('Yedek dosyası bozuk')
      if (confirm('Bu cihazdaki portföy, listeler, çizimler ve şablonlar dosyadakiyle değiştirilecek. Devam edilsin mi?')) write({ t: 0, app: b.app, tg: b.tg, ls: b.ls })
      return
    }
    const r = fromCsv(text, txs)
    if (!r.add.length) return setMsg(r.dup ? `Yeni işlem yok; ${r.dup} işlem zaten kayıtlı` : 'Okunabilir işlem bulunamadı. Sütunlar: Tarih;Sembol;İşlem;Adet;Fiyat;Not')
    const bad = r.bad.length ? ` Okunamayan satırlar: ${r.bad.slice(0, 10).join(', ')}.` : ''
    if (!confirm(`${r.add.length} işlem portföye eklenecek.${r.dup ? ` ${r.dup} işlem zaten kayıtlı.` : ''}${bad} Devam edilsin mi?`)) return
    addTxs(r.add)
    setMsg(`${r.add.length} işlem eklendi.${bad}`)
  }
  return (
    <div className="space-y-2">
      <b>Dosya</b>
      <p className="text-mute">Tam yedek; portföy, listeler, çizimler ve şablonları içerir (alarmlar hariç). İşlem listesi Excel’de açılabilir. Telegram bilgileriniz dosyaya yazılmaz.</p>
      <div className="flex flex-wrap gap-1">
        <button className="btn border border-line" onClick={() => save(`KingOfTrade_yedek_${today()}.json`, JSON.stringify({ kot: 1, ...collect(), tg: ['', ''] }), 'application/json')}>Tam yedeği indir</button>
        <button className="btn border border-line" disabled={!txs.length} onClick={() => save(`KingOfTrade_islemler_${today()}.csv`, toCsv(txs), 'text/csv')}>İşlemleri indir (CSV)</button>
        <button className="btn border border-line" onClick={() => pick.current?.click()}>Dosyadan yükle</button>
      </div>
      <input ref={pick} type="file" accept=".json,.csv,.txt,application/json,text/csv,text/plain" className="hidden" aria-label="Yedek veya işlem dosyası" onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) load(f).catch(() => setMsg('Dosya okunamadı'))
      }} />
      {msg && <p className="text-mute">{msg}</p>}
    </div>
  )
}
