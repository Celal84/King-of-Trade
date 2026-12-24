import { useEffect, useMemo, useState } from 'react'
import { usePortfolio, thesesOf } from '../store/portfolio'
import type { CorpAction } from '../lib/marketData'
import { bonusTx, loadActions, pendingEvents, type CorpEvent } from '../lib/corp'
import { displayName } from '../data/symbols'
import { fmt } from '../lib/candles'

/** Portföydeki hisselerin işlenmemiş temettü ve sermaye artırımları. */
export default function CorpEvents() {
  const { txs, divs, ignored, addDiv, addTxs, ignore } = usePortfolio()
  const [actions, setActions] = useState<Record<string, CorpAction[]>>({})
  const symbols = [...new Set(txs.map((t) => t.symbol))].sort().join(',')
  useEffect(() => {
    let alive = true
    if (symbols) loadActions(symbols.split(',')).then((a) => alive && setActions(a))
    return () => {
      alive = false
    }
  }, [symbols])
  const list = useMemo(() => pendingEvents(txs, divs, ignored, actions), [txs, divs, ignored, actions])
  if (!list.length) return null
  // Aynı hissenin daha eski sermaye artırımı bekliyorsa sonraki kayıtların adedi yanlış olur: sırayla işlenir
  const blocked = (e: CorpEvent) => list.some((x) => x.symbol === e.symbol && x.kind !== 'div' && x.at < e.at)
  const div = (e: CorpEvent, cash: boolean) => addDiv({ id: e.id, symbol: e.symbol, date: e.at, qty: e.held, perShare: e.rate, net: +(e.held * e.rate).toFixed(2) }, cash)
  return (
    <section className="rounded border border-acc/60 p-2 space-y-1" aria-label="İşlenmemiş temettü ve bedelsizler">
      <b>Temettü ve sermaye artırımları ({list.length})</b>
      <p className="text-mute text-[11px]">Hisseyi elinizde tutarken gerçekleşmiş, portföye işlenmemiş kayıtlar. Adet veya maliyeti zaten elle düzelttiyseniz “Yok say”ı seçin.</p>
      <ul className="divide-y divide-line">
        {list.map((e) => (
          <li key={e.id} className="py-1.5 space-y-1">
            <div className="flex justify-between gap-2"><span><b>{displayName(e.symbol)}</b> · {e.label}</span><span className="text-mute">{new Date(e.at).toLocaleDateString('tr-TR', { timeZone: 'Europe/Istanbul' })}</span></div>
            <div className="text-mute tabular-nums">{e.kind === 'div' ? `${fmt(e.held, 0)} adet × ${fmt(e.rate, 4)} = ${fmt(e.held * e.rate, 2)} ₺ net` : e.kind === 'bonus' ? `${fmt(e.held, 0)} adet → ${fmt(e.held + Math.floor(e.held * e.rate + 1e-6), 0)} adet; toplam maliyet aynı kalır` : `${fmt(e.held * e.rate, 0)} adetlik yeni pay hakkı. Kullandıysanız alış olarak ekleyin.`}</div>
            <div className="flex gap-1">
              {blocked(e) ? <span className="text-mute self-center">Önce daha eski sermaye artırımını işleyin.</span> : e.kind === 'div' ? (
                <><button className="btn h-7 border border-up text-up" onClick={() => div(e, false)}>İşle</button><button className="btn h-7 border border-line" onClick={() => div(e, true)}>İşle ve nakde ekle</button></>
              ) : e.kind === 'bonus' && <button className="btn h-7 border border-up text-up" onClick={() => addTxs([bonusTx(e, thesesOf(txs.filter((t) => t.date < e.at)).get(e.symbol))])}>İşle</button>}
              <button className="btn h-7 text-mute ml-auto" onClick={() => ignore(e.id)}>Yok say</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
