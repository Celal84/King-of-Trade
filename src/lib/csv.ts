import { displayName, isKnown } from '../data/symbols'
import type { Tx } from '../store/portfolio'

const HEAD = 'Tarih;Sembol;İşlem;Adet;Fiyat;Not'
const two = (n: number) => String(n).padStart(2, '0')
const stamp = (t: number) => {
  const d = new Date(t)
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`
}
const n = (v: number) => String(v).replace('.', ',')
const clean = (s: string) => s.replace(/[;\r\n]+/g, ' ')

export const toCsv = (txs: Tx[]) => `\uFEFF${[HEAD, ...txs.map((t) => [stamp(t.date), displayName(t.symbol), t.side === 'buy' ? 'Alış' : 'Satış', n(t.qty), n(t.price), clean(t.note ?? '')].join(';'))].join('\r\n')}`

/** Hem 1.234,56 hem 1234.56 biçimini okur. `dots`: 1.500 gibi yazımlarda nokta binlik ayırıcıdır. */
function num(s: string, dots: boolean): number {
  const v = s.replace(/[^\d.,-]/g, '')
  if (dots && /^\d{1,3}(\.\d{3})+$/.test(v)) return +v.replace(/\./g, '')
  if (v.includes(',') && v.includes('.')) return v.lastIndexOf(',') > v.lastIndexOf('.') ? +v.replace(/\./g, '').replace(',', '.') : +v.replace(/,/g, '')
  return v ? +v.replace(',', '.') : NaN
}
function date(s: string): number {
  const time = s.match(/(\d{1,2}):(\d{2})/)
  const [h, m] = time ? [+time[1], +time[2]] : [12, 0]
  const tr = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})/)
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  const [y, mo, d] = tr ? [+tr[3], +tr[2], +tr[1]] : iso ? [+iso[1], +iso[2], +iso[3]] : [NaN, NaN, NaN]
  const t = new Date(y, mo - 1, d, h, m)
  return t.getMonth() === mo - 1 && t.getDate() === d ? t.getTime() : NaN
}
const sig = (t: Pick<Tx, 'date' | 'symbol' | 'side' | 'qty' | 'price'>) => `${stamp(t.date)}|${t.symbol}|${t.side}|${t.qty}|${t.price}`

/** İşlem listesini okur. Zaten kayıtlı işlemler atlanır; okunamayan satırlar numarasıyla bildirilir. */
export function fromCsv(text: string, have: Tx[], bySymbol: (code: string) => string | undefined = lookup): { add: Tx[]; dup: number; bad: number[] } {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const left = new Map<string, number>()
  have.forEach((t) => left.set(sig(t), (left.get(sig(t)) ?? 0) + 1))
  const seen = new Map<string, number>()
  const add: Tx[] = []
  const bad: number[] = []
  // Dosyada ondalık virgül kullanılmışsa fiyatlardaki nokta binlik ayırıcıdır
  const comma = lines.some((l) => l.includes(';') && /\d,\d/.test(l.split(';')[4] ?? ''))
  let dup = 0
  lines.forEach((line, i) => {
    if (!line.trim()) return
    const c = line.split(line.includes(';') ? ';' : line.includes('\t') ? '\t' : ',').map((x) => x.trim().replace(/^"|"$/g, ''))
    if (/^tarih/i.test(c[0])) return
    const symbol = bySymbol(c[1] ?? '')
    const kind = (c[2] ?? '').toLocaleLowerCase('tr')
    const side = /^(al|buy)/.test(kind) ? 'buy' : /^(sat|sell)/.test(kind) ? 'sell' : undefined
    const row = { date: date(c[0]), qty: num(c[3] ?? '', line.includes(';')), price: num(c[4] ?? '', comma) }
    if (!symbol || !side || !isFinite(row.date) || !(row.qty > 0) || !(row.price > 0 || (row.price === 0 && side === 'buy'))) return void bad.push(i + 1)
    const key = sig({ ...row, symbol, side })
    if ((left.get(key) ?? 0) > 0) return void (left.set(key, left.get(key)! - 1), dup++)
    const k = (seen.get(key) ?? 0) + 1
    seen.set(key, k)
    add.push({ id: `csv:${key}:${k}`, symbol, side, ...row, note: c[5] || undefined })
  })
  return { add, dup, bad }
}
function lookup(code: string): string | undefined {
  const s = code.toUpperCase()
  if (isKnown(s)) return s
  const bare = s.replace(/\.E$/, '')
  return /^[A-Z0-9]{3,6}$/.test(bare) ? `${bare}.IS` : undefined
}
