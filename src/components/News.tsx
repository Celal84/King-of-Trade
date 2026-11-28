import { useEffect, useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { getNews, type NewsItem } from '../lib/marketData'

/** Haber başlıkları: sembol verilirse o şirketin, verilmezse Türkiye hisse piyasasının haberleri. */
export default function News({ symbol }: { symbol?: string }) {
  const [list, setList] = useState<NewsItem[] | null>(null)
  const [err, setErr] = useState(false)
  useEffect(() => {
    let alive = true
    setList(null)
    setErr(false)
    getNews(symbol).then((d) => alive && setList(d), () => alive && setErr(true))
    return () => {
      alive = false
    }
  }, [symbol])
  if (err) return <p className="p-3 text-xs text-down">Haberler alınamadı.</p>
  if (!list) return <p className="p-3 text-xs text-mute">Yükleniyor…</p>
  if (!list.length) return <p className="p-3 text-xs text-mute">Haber bulunamadı.</p>
  return (
    <ul className="divide-y divide-line text-xs">
      {list.slice(0, 80).map((n) => (
        <li key={n.id}>
          <a className="block px-2 py-1.5 hover:bg-line/50" href={n.url} target="_blank" rel="noreferrer">
            <div className="flex items-center gap-1 text-[10px] text-mute"><span>{new Date(n.at).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' })}</span><span className="truncate flex-1">· {n.source}</span><ExternalLink size={10} /></div>
            <div>{n.title}</div>
          </a>
        </li>
      ))}
    </ul>
  )
}
