import { useEffect } from 'react'
import { useApp } from '../store/app'
import { usePaper } from '../store/paper'
import { usePine } from '../store/pine'
import { usePortfolio } from '../store/portfolio'
import { freezeStorage, isFrozen } from './storage'
import { merge3, stable } from './merge'
import { CODE_RE, cloudGet, cloudPut, cloudReady, syncCode } from './cloud'

// Yedeklenen veriler: uygulama deposundan seçili alanlar + ham localStorage anahtarları (çizimler, sanal portföy, Pine scriptleri).
const APP_KEYS = ['lists', 'listIdx', 'templates', 'scans', 'notes', 'indicatorConfig', 'flags'] as const
const LS_KEYS = ['kot:paper', 'kot:pine', 'kot:pf']
const LS_PREFIX = 'kot:draw:'
const APP_STORE = 'kot:app'
const DEBOUNCE = 8_000
const MIN_GAP = 60_000
export const DIRTY_EVENT = 'kot:dirty'

interface Backup { from?: number; t: number; app: Record<string, unknown>; tg: [string, string]; ls: Record<string, string> }

export function collect(): Omit<Backup, 't'> {
  const st = useApp.getState()
  const ls: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && (k.startsWith(LS_PREFIX) || LS_KEYS.includes(k))) ls[k] = localStorage.getItem(k) ?? ''
  }
  return { app: Object.fromEntries(APP_KEYS.map((k) => [k, st[k]])), tg: [st.settings.tgToken, st.settings.tgChat], ls }
}

const parsed = (v: string): unknown => {
  try {
    return JSON.parse(v)
  } catch {
    return v
  }
}
type Data = Omit<Backup, 't'>
type Tree = { app: Record<string, unknown>; tg: [string, string]; ls: Record<string, unknown> }
/** Birleştirme ve karşılaştırma için açılmış hal: iç metinler JSON olarak çözülür. */
const tree = (b: Data): Tree => ({ app: Object.fromEntries(APP_KEYS.map((k) => [k, b.app[k]])), tg: b.tg, ls: Object.fromEntries(Object.entries(b.ls).map(([k, v]) => [k, parsed(v)])) })
/** Karşılaştırma metni: anahtar sırası farklı olsa da aynı içerik aynı sayılır. */
const signature = (b: Data) => stable(tree(b))

/** Son eşitlenen ortak hal; iki tarafın değişiklikleri buna göre ayırt edilip birleştirilir. */
const BASE = 'kot:base'
const writeBase = ({ app, tg, ls }: Data) => {
  try {
    localStorage.setItem(BASE, JSON.stringify({ app, tg, ls }))
  } catch {
    localStorage.removeItem(BASE)
  }
}
const readBase = () => parsed(localStorage.getItem(BASE) ?? 'null') as Data | null

type Pf = { state?: { cash?: number; divs?: { id: string; net: number; toCash?: boolean }[] } } | undefined
/** İki cihaz da nakdi değiştirdiyse diğer cihazın nakde eklediği temettüler de hesaba katılır. */
function addCash(out: Pf, base: Pf, mine: Pf, theirs: Pf) {
  const [b, m, t] = [base?.state, mine?.state, theirs?.state]
  if (!out?.state || !b || !m || !t || m.cash === b.cash || t.cash === b.cash || m.cash === t.cash) return
  const known = new Set([...(b.divs ?? []), ...(m.divs ?? [])].map((d) => d.id))
  out.state.cash = +((m.cash ?? 0) + (t.divs ?? []).filter((d) => d.toCash && !known.has(d.id)).reduce((a, d) => a + d.net, 0)).toFixed(2)
}

/** Bu cihazdaki ve sunucudaki değişiklikleri birleştirir. Çizimler tek tek, işlemler kimliğine göre birleşir. */
export function mergeBackups(base: Data, mine: Data, theirs: Data): Data {
  const [b, m, t] = [tree(base), tree(mine), tree(theirs)]
  const ls: Record<string, string> = {}
  for (const k of new Set([...Object.keys(m.ls), ...Object.keys(t.ls)])) {
    // Sanal hesapta nakit, emir ve pozisyon birbirine bağlıdır: parça parça değil bütün olarak alınır
    const v = k === 'kot:paper' ? (stable(m.ls[k]) === stable(b.ls[k]) ? t.ls[k] : m.ls[k]) : merge3(b.ls[k], m.ls[k], t.ls[k], k.startsWith(LS_PREFIX) ? 'drawings' : '')
    if (k === 'kot:pf' && v) addCash(v as Pf, b.ls[k] as Pf, m.ls[k] as Pf, t.ls[k] as Pf)
    if (v !== undefined) ls[k] = typeof v === 'string' ? v : JSON.stringify(v)
  }
  const app = merge3(b.app, m.app, t.app) as Record<string, unknown>
  // İki cihazda farklı listeler silinirse birleşim boş kalabilir
  if (Array.isArray(app.lists) && !app.lists.length) app.lists = m.app.lists
  return { app, tg: merge3(b.tg, m.tg, t.tg) as [string, string], ls }
}

const APPLIED = 'kot:applied'
/** Bu oturumda aynı yedek zaten uygulandı mı? Uygulandıysa tekrar uygulanmaz: sayfa yenilenme döngüsüne giremez. */
const alreadyApplied = (b: Backup) => sessionStorage.getItem(APPLIED) === String(b.t)

/** Yedeği yerel depoya yazar ve sayfayı yeniden yükler. */
function apply(b: Backup, code: string, base: Data = b) {
  writeBase(base)
  write(b, { syncCode: code, syncOn: true, syncAt: b.t })
}

/** Verileri yerel depoya yazar ve sayfayı yeniden yükler. */
export function write(b: Backup, extra: object = {}) {
  Object.keys(localStorage).filter((k) => k.startsWith(LS_PREFIX)).forEach((k) => localStorage.removeItem(k))
  Object.entries(b.ls).forEach(([k, v]) => localStorage.setItem(k, v))
  const saved = JSON.parse(localStorage.getItem(APP_STORE) ?? '{"state":{},"version":1}') as { state: Record<string, unknown> }
  const settings = { ...useApp.getState().settings, ...extra, ...(b.tg[0] ? { tgToken: b.tg[0], tgChat: b.tg[1] } : {}) }
  saved.state = { ...saved.state, ...b.app, settings }
  localStorage.setItem(APP_STORE, JSON.stringify(saved))
  sessionStorage.setItem(APPLIED, String(b.t))
  // Yenileme başlayana kadar gelen fiyat güncellemeleri eski kaydı geri yazmasın
  freezeStorage()
  location.reload()
}

let pushed = ''
let lastPush = 0

/** Sunucudaki yeni hali alır: burada değişiklik yoksa olduğu gibi, varsa birleştirerek. Sayfa yenilenecekse true döner. */
function receive(b: Backup): boolean {
  const mine = collect()
  const base = readBase()
  const here = signature(mine)
  // Gönderen bizim son halimizi görmeden yazdıysa (sunucu gecikmeli okuma) hiçbir şey silinmiş sayılmaz: iki taraf birleştirilir.
  // Ortak hal bilinmiyorsa (eski sürümden geçiş) sunucudaki geçerlidir
  const stale = b.from !== undefined && b.from < (useApp.getState().settings.syncAt ?? 0)
  const next = stale ? { ...mergeBackups({ app: {}, tg: ['', ''], ls: {} }, mine, b), t: b.t } : !base || signature(base) === here ? b : { ...mergeBackups(base, mine, b), t: b.t }
  if (signature(next) !== here) {
    if (!alreadyApplied(b)) apply(next, syncCode(), b)
    return true
  }
  writeBase(b)
  useApp.getState().setSettings({ syncAt: b.t })
  pushed = signature(b)
  return false
}

export async function backup(force = false): Promise<void> {
  if (isFrozen() || (!force && signature(collect()) === pushed)) return
  // Başka cihaz bu arada yazdıysa üstüne yazılmaz, önce birleştirilir
  const remote = await cloudGet<Backup>('u')
  if (isFrozen()) return
  if (remote && remote.t > (useApp.getState().settings.syncAt ?? 0) && receive(remote)) return
  const data = collect()
  // Cihaz saatleri farklı olsa da yeni yedek öncekinden daha yeni sayılır
  const from = useApp.getState().settings.syncAt ?? 0
  const t = Math.max(Date.now(), from + 1)
  await cloudPut('u', { t, from, ...data })
  pushed = signature(data)
  writeBase(data)
  lastPush = Date.now()
  useApp.getState().setSettings({ syncAt: t })
}

/** Kodla geri yükleme: başarılıysa sayfa yeniden yüklenir, yedek yoksa false döner. */
export async function restore(code: string): Promise<boolean> {
  if (!CODE_RE.test(code)) return false
  const b = await cloudGet<Backup>('u', code)
  if (!b) return false
  apply(b, code)
  return true
}

export function useCloudSync() {
  const on = useApp((s) => !!s.settings.syncOn)
  useEffect(() => {
    if (!on || !cloudReady()) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let ready = false
    let alive = true
    const schedule = () => {
      if (!ready) return
      clearTimeout(timer)
      timer = setTimeout(() => {
        // Birleştirme sayfayı yenileyebilir: form doldurulurken yapılmaz
        if (useApp.getState().txForm || document.activeElement?.matches('input, textarea, select')) schedule()
        else backup().catch(() => undefined)
      }, Math.max(DEBOUNCE, lastPush + MIN_GAP - Date.now()))
    }
    let checked = Date.now()
    cloudGet<Backup>('u').then((b) => {
      if (!alive) return
      if (b && b.t > (useApp.getState().settings.syncAt ?? 0)) {
        if (receive(b)) return
      } else if (b) {
        pushed = signature(b)
        if (!readBase()) writeBase(b)
      }
      ready = true
      schedule()
    }).catch(() => {
      ready = true
    })
    // Uygulamaya geri dönüldüğünde başka cihazın yeni yedeği varsa alınır; arka plana geçerken bekleyen değişiklik hemen gönderilir.
    // İki tarafta da değişiklik varsa birleştirilir.
    const onVisible = () => {
      if (!ready || isFrozen()) return
      if (document.visibilityState === 'hidden') {
        clearTimeout(timer)
        backup().catch(() => undefined)
        return
      }
      if (Date.now() - checked < MIN_GAP) return
      checked = Date.now()
      cloudGet<Backup>('u').then((b) => {
        if (!alive || isFrozen() || !b || b.t <= (useApp.getState().settings.syncAt ?? 0)) return
        if (!receive(b)) schedule()
      }).catch(() => undefined)
    }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    const unsub = [
      // Yalnızca yedeklenen alanlar: fiyat akışı sayacı sürekli sıfırlayıp yedeği sonsuza dek ertelemesin
      useApp.subscribe((s, p) => (APP_KEYS.some((k) => s[k] !== p[k]) || s.settings.tgToken !== p.settings.tgToken || s.settings.tgChat !== p.settings.tgChat) && schedule()),
      usePaper.subscribe(schedule), usePine.subscribe(schedule), usePortfolio.subscribe(schedule),
    ]
    window.addEventListener(DIRTY_EVENT, schedule)
    return () => {
      alive = false
      clearTimeout(timer)
      unsub.forEach((u) => u())
      window.removeEventListener(DIRTY_EVENT, schedule)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [on])
}
