type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** Anahtar sırasından bağımsız metin: aynı içerik her zaman aynı metni verir. */
export function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`
  if (isObj(v)) return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}

const keyOf = (v: unknown) => (isObj(v) ? (v.id ?? v.name) : undefined)

/** Üç yollu birleştirme: yalnızca bir tarafın değiştirdiği alan o taraftan alınır; iki taraf da aynı alanı değiştirdiyse buradaki kazanır.
 *  Kimliği (id/ad) olan kayıt listeleri kayıt kayıt birleşir: iki cihazda eklenen işlemlerin ikisi de kalır, silinen silinmiş kalır. */
export function merge3(base: unknown, mine: unknown, theirs: unknown, key = ''): unknown {
  const [b, m, t] = [stable(base), stable(mine), stable(theirs)]
  if (m === t || t === b) return mine
  if (m === b) return theirs
  if (isObj(mine) && isObj(theirs)) {
    const from = isObj(base) ? base : {}
    const out: Obj = {}
    for (const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])) {
      const v = merge3(from[k], mine[k], theirs[k], k)
      if (v !== undefined) out[k] = v
    }
    return out
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const all = [...mine, ...theirs]
    const id = all.every((x) => keyOf(x) !== undefined) ? keyOf : key === 'symbols' || key === 'drawings' ? stable : undefined
    if (!id) return mine
    const index = (l: unknown[]) => new Map(l.map((x) => [id(x), x]))
    const [bi, mi, ti] = [index(Array.isArray(base) ? base : []), index(mine), index(theirs)]
    return [...new Set([...mi.keys(), ...ti.keys()])].flatMap((k) => {
      const v = merge3(bi.get(k), mi.get(k), ti.get(k))
      return v === undefined ? [] : [v]
    })
  }
  return mine
}
