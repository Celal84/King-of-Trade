import { Capacitor } from '@capacitor/core'
import { useApp } from '../store/app'

interface Proxy {
  wrap: (url: string) => string
  unwrap?: (body: unknown) => unknown
}

const enc = encodeURIComponent
const PUBLIC: Proxy[] = [
  { wrap: (u) => `https://api.allorigins.win/get?url=${enc(u)}`, unwrap: (b) => JSON.parse((b as { contents: string }).contents) },
  { wrap: (u) => `https://api.allorigins.win/raw?url=${enc(u)}` },
  { wrap: (u) => `https://api.codetabs.com/v1/proxy?quest=${enc(u)}` },
]
const TTL = 60_000
const TIMEOUT = 8_000
const MAX_CACHE = 120
const cache = new Map<string, { t: number; p: Promise<unknown> }>()

const DEFAULT_PROXY: string = import.meta.env.VITE_PROXY_URL || ''

/** Kendi Worker adresi: ayarlardaki değer, yoksa derlemeyle gelen varsayılan. */
export const workerUrl = () => (useApp.getState().settings.proxyUrl.trim() || DEFAULT_PROXY).replace(/\/+$/, '')

/** Canlı kaynak (native HTTP veya kendi proxy'miz) tanımlı mı? */
export const hasLiveSource = () => Capacitor.isNativePlatform() || !!workerUrl()

function proxies(): Proxy[] {
  if (Capacitor.isNativePlatform()) return [{ wrap: (u) => u }]
  const own = workerUrl()
  return own ? [{ wrap: (u) => `${own}/?url=${enc(u)}` }, ...PUBLIC] : PUBLIC
}

export async function getJson(url: string, timeout = TIMEOUT): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout) })
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return r.json()
}

const markProxy = (down: boolean) => useApp.getState().proxyDown !== down && useApp.getState().set({ proxyDown: down })

// Kendi sunucumuz yanıt vermediyse kısa süre yeniden denenmez; her istek ayrı ayrı zaman aşımını beklemez
const DOWN_MS = 10_000
// Ağ hatası 2, kaynağın hata yanıtı 1 puan; başarılı yanıt sıfırlar. Tek bir yavaş veya hatalı istek sunucuyu kapatmaz
const TRIP = 4
let downUntil = 0
let strikes = 0
const viaProxy = async (p: Proxy, url: string) => {
  const body = await getJson(p.wrap(url))
  return p.unwrap ? p.unwrap(body) : body
}

/** Yalnızca kendi sunucumuz (Android'de doğrudan kaynak). Hata alınırsa çağıran önce anlık görüntüyü dener. */
async function viaOwn(url: string): Promise<unknown> {
  if (Date.now() < downUntil) throw new Error('Sunucu yanıt vermiyor')
  try {
    const j = await viaProxy(proxies()[0], url)
    strikes = 0
    markProxy(false)
    return j
  } catch (e) {
    // "Böyle bir veri yok" yanıtı sunucunun çalıştığını gösterir
    const status = e instanceof Error && /^HTTP \d/.test(e.message)
    if (status && (e as Error).message === 'HTTP 404') {
      strikes = 0
      markProxy(false)
    } else if (navigator.onLine !== false && (strikes += status ? 1 : 2) >= TRIP) {
      // Süre dolunca tek bir deneme yapılır; o da düşerse yeniden kapanır
      strikes = TRIP - 1
      downUntil = Date.now() + DOWN_MS
      markProxy(!Capacitor.isNativePlatform())
    }
    throw e
  }
}

/** Genel yedek vekiller aynı anda denenir, ilk yanıt kullanılır. */
const viaPublic = (url: string): Promise<unknown> =>
  Capacitor.isNativePlatform() ? Promise.reject(new Error('Veri alınamadı')) : Promise.any(PUBLIC.map((p) => viaProxy(p, url))).catch(() => Promise.reject(new Error('Veri kaynağına ulaşılamadı')))

const tryAll = (url: string): Promise<unknown> =>
  !hasLiveSource() ? viaPublic(url) : viaOwn(url).catch((e: unknown) => (e instanceof Error && e.message === 'HTTP 404' ? Promise.reject(e) : viaPublic(url)))

export function cached<T>(key: string, ttl: number, load: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.t < ttl) return hit.p as Promise<T>
  const p = load()
  cache.delete(key)
  cache.set(key, { t: Date.now(), p })
  // Gezilen her sembolün yanıtı bellekte birikmesin: en eski kayıtlar atılır
  if (cache.size > MAX_CACHE) cache.delete(cache.keys().next().value!)
  p.catch(() => cache.get(key)?.p === p && cache.delete(key))
  return p
}

export type Via = 'all' | 'own' | 'public'
export const proxiedJson = <T>(url: string, ttl = TTL, via: Via = 'all'): Promise<T> =>
  cached(via === 'all' ? url : `${via}:${url}`, ttl, () => (via === 'own' ? viaOwn(url) : via === 'public' ? viaPublic(url) : tryAll(url)) as Promise<T>)
