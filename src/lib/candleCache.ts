import type { Candle } from '../types'

// Son görülen mumlar cihazda saklanır: grafik ağ beklenmeden açılır, bağlantı yokken de son hali görünür.
const MAX = 40
export interface Saved { key: string; at: number; list: Candle[] }
const mem = new Map<string, Saved>()
let db: Promise<IDBDatabase | null> | undefined

const open = () => (db ??= new Promise((ok) => {
  try {
    const r = indexedDB.open('kot', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('candles', { keyPath: 'key' }).createIndex('at', 'at')
    r.onsuccess = () => ok(r.result)
    r.onerror = r.onblocked = () => ok(null)
  } catch {
    ok(null)
  }
}))
const store = async (mode: IDBTransactionMode) => {
  const d = await open()
  try {
    return d?.transaction('candles', mode).objectStore('candles')
  } catch {
    // iOS arka plandan dönüşte bağlantıyı kapatabilir: bir sonraki çağrıda yeniden açılır
    db = undefined
    return undefined
  }
}

export async function recall(key: string): Promise<Saved | undefined> {
  const hit = mem.get(key)
  if (hit) return hit
  const s = await store('readonly')
  if (!s) return undefined
  return new Promise((ok) => {
    const r = s.get(key)
    r.onsuccess = () => ok(r.result as Saved | undefined)
    r.onerror = () => ok(undefined)
  })
}

export async function remember(key: string, list: Candle[]): Promise<void> {
  if (!list.length) return
  const row: Saved = { key, at: Date.now(), list }
  mem.delete(key)
  mem.set(key, row)
  if (mem.size > MAX) mem.delete(mem.keys().next().value!)
  const s = await store('readwrite')
  if (!s) return
  try {
    s.put(row)
    const n = s.count()
    n.onsuccess = () => {
      let extra = n.result - MAX
      if (extra <= 0) return
      const c = s.index('at').openCursor()
      c.onsuccess = () => {
        if (!c.result || extra-- <= 0) return
        c.result.delete()
        c.result.continue()
      }
    }
  } catch {
    /* depo dolu veya kapalı: yalnızca bellekte kalır */
  }
}
