import { getCorpActions, type CorpAction } from './marketData'
import { positionsOf, type Dividend, type Tx } from '../store/portfolio'
import { fmt } from './candles'

const TR = 3 * 3_600_000
const DAY = 86_400_000
export interface CorpEvent {
  id: string; symbol: string; at: number; kind: 'div' | 'bonus' | 'rights'
  /** O gün eldeki adet. */
  held: number
  /** Temettü: hisse başı net TL; bedelsiz/bedelli: oran (%100 = 1). */
  rate: number
  label: string
}
const heldBefore = (txs: Tx[], symbol: string, at: number) => positionsOf(txs.filter((t) => t.symbol === symbol && t.date < at))[0]?.qty ?? 0

/** Elde tutulan dönemde gerçekleşmiş, henüz işlenmemiş temettü ve sermaye artırımları (eskiden yeniye). */
export function pendingEvents(txs: Tx[], divs: Dividend[], ignored: string[], actions: Record<string, CorpAction[]>, now = Date.now()): CorpEvent[] {
  const done = new Set([...txs.map((t) => t.id), ...divs.map((d) => d.id), ...ignored])
  const out: CorpEvent[] = []
  for (const [symbol, list] of Object.entries(actions)) for (const a of list) {
    // Hak kazanma: işlem gününün (TSİ) başında elde olan adet
    const at = Math.floor((a.at + TR) / DAY) * DAY - TR
    if (at > now) continue
    const held = heldBefore(txs, symbol, at)
    if (!(held > 0)) continue
    const day = new Date(at + TR).toISOString().slice(0, 10)
    const add = (kind: CorpEvent['kind'], rate: number, label: string) => {
      const id = `${kind}:${symbol}:${day}`
      // CSV'den veya elle girilmiş aynı günkü bedelsiz de işlenmiş sayılır
      const entered = kind === 'bonus' && txs.some((t) => t.symbol === symbol && t.side === 'buy' && t.price === 0 && Math.floor((t.date + TR) / DAY) === Math.floor((at + TR) / DAY))
      if (rate > 0 && !done.has(id) && !entered) out.push({ id, symbol, at, kind, held, rate, label })
    }
    add('bonus', a.bonus / 100, `Bedelsiz %${fmt(a.bonus, a.bonus % 1 ? 2 : 0)}`)
    add('rights', a.rights / 100, `Bedelli %${fmt(a.rights, a.rights % 1 ? 2 : 0)}`)
    add('div', a.cashNet / 100, `Temettü: hisse başı net ${fmt(a.cashNet / 100, 4)} ₺`)
  }
  return out.sort((a, b) => a.at - b.at)
}

/** Bedelsiz pay: sıfır maliyetli alış olarak yazılır; toplam maliyet değişmez, ortalama düşer. Stop ve hedef de aynı oranda bölünür. */
export function bonusTx(e: CorpEvent, plan?: { stop?: number; target?: number }): Tx {
  const f = (v?: number) => (v ? +(v / (1 + e.rate)).toFixed(4) : undefined)
  return { id: e.id, symbol: e.symbol, side: 'buy', qty: Math.floor(e.held * e.rate + 1e-6), price: 0, date: e.at, note: e.label, stop: f(plan?.stop), target: f(plan?.target) }
}

export async function loadActions(symbols: string[]): Promise<Record<string, CorpAction[]>> {
  const list = await Promise.all(symbols.filter((s) => s.endsWith('.IS')).map((s) => getCorpActions(s).then((i) => [s, i.actions] as const, () => [s, []] as const)))
  return Object.fromEntries(list) as Record<string, CorpAction[]>
}
