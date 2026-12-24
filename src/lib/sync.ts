import { useEffect } from 'react'
import { useApp } from '../store/app'
import { usePaper } from '../store/paper'
import { usePine } from '../store/pine'
import { usePortfolio } from '../store/portfolio'
import { freezeStorage, isFrozen } from './storage'
import { CODE_RE, cloudGet, cloudPut, cloudReady, syncCode } from './cloud'

// Yedeklenen veriler: uygulama deposundan seçili alanlar + ham localStorage anahtarları (çizimler, sanal portföy, Pine scriptleri).
const APP_KEYS = ['lists', 'listIdx', 'templates', 'scans', 'notes', 'indicatorConfig', 'flags'] as const
const LS_KEYS = ['kot:paper', 'kot:pine', 'kot:pf']
const LS_PREFIX = 'kot:draw:'
const APP_STORE = 'kot:app'
const DEBOUNCE = 8_000
const MIN_GAP = 60_000
export const DIRTY_EVENT = 'kot:dirty'

interface Backup { t: number; app: Record<string, unknown>; tg: [string, string]; ls: Record<string, string> }

function collect(): Omit<Backup, 't'> {
  const st = useApp.getState()
  const ls: Record<string, string> = {}
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)
    if (k && (k.startsWith(LS_PREFIX) || LS_KEYS.includes(k))) ls[k] = localStorage.getItem(k) ?? ''
  }
  return { app: Object.fromEntries(APP_KEYS.map((k) => [k, st[k]])), tg: [st.settings.tgToken, st.settings.tgChat], ls }
}

/** Karşılaştırma metni: tarayıcı anahtarları farklı sırada verebildiği için sıralanır; yoksa aynı veri değişmiş sanılır. */
const signature = (b: Omit<Backup, 't'>) => JSON.stringify([APP_KEYS.map((k) => b.app[k] ?? null), b.tg, Object.entries(b.ls).sort(([a], [c]) => (a < c ? -1 : 1))])

const APPLIED = 'kot:applied'
/** Bu oturumda aynı yedek zaten uygulandı mı? Uygulandıysa tekrar uygulanmaz: sayfa yenilenme döngüsüne giremez. */
const alreadyApplied = (b: Backup) => sessionStorage.getItem(APPLIED) === String(b.t)

/** Yedeği yerel depoya yazar ve sayfayı yeniden yükler. */
function apply(b: Backup, code: string) {
  Object.keys(localStorage).filter((k) => k.startsWith(LS_PREFIX)).forEach((k) => localStorage.removeItem(k))
  Object.entries(b.ls).forEach(([k, v]) => localStorage.setItem(k, v))
  const saved = JSON.parse(localStorage.getItem(APP_STORE) ?? '{"state":{},"version":1}') as { state: Record<string, unknown> }
  const settings = { ...useApp.getState().settings, syncCode: code, syncOn: true, syncAt: b.t, ...(b.tg[0] ? { tgToken: b.tg[0], tgChat: b.tg[1] } : {}) }
  saved.state = { ...saved.state, ...b.app, settings }
  localStorage.setItem(APP_STORE, JSON.stringify(saved))
  sessionStorage.setItem(APPLIED, String(b.t))
  // Yenileme başlayana kadar gelen fiyat güncellemeleri eski kaydı geri yazmasın
  freezeStorage()
  location.reload()
}

let pushed = ''
let lastPush = 0

export async function backup(force = false): Promise<void> {
  if (isFrozen()) return
  const data = collect()
  const body = signature(data)
  if (!force && body === pushed) return
  // Cihaz saatleri farklı olsa da yeni yedek öncekinden daha yeni sayılır
  const t = Math.max(Date.now(), (useApp.getState().settings.syncAt ?? 0) + 1)
  await cloudPut('u', { t, ...data })
  pushed = body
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
      timer = setTimeout(() => backup().catch(() => undefined), Math.max(DEBOUNCE, lastPush + MIN_GAP - Date.now()))
    }
    let checked = Date.now()
    cloudGet<Backup>('u').then((b) => {
      if (!alive) return
      if (b && b.t > (useApp.getState().settings.syncAt ?? 0)) {
        if (signature(b) !== signature(collect())) return alreadyApplied(b) ? undefined : apply(b, syncCode())
        useApp.getState().setSettings({ syncAt: b.t })
      }
      pushed = b ? signature(b) : ''
      ready = true
      schedule()
    }).catch(() => {
      ready = true
    })
    // Uygulamaya geri dönüldüğünde başka cihazın yeni yedeği varsa alınır; arka plana geçerken bekleyen değişiklik hemen gönderilir.
    // Bu cihazda gönderilmemiş değişiklik varsa yedek alınmaz, buradaki sürüm gönderilir (son değişiklik kazanır).
    const onVisible = () => {
      if (!ready || isFrozen()) return
      const dirty = signature(collect()) !== pushed
      if (document.visibilityState === 'hidden') {
        if (dirty) (clearTimeout(timer), backup().catch(() => undefined))
        return
      }
      if (Date.now() - checked < MIN_GAP) return
      checked = Date.now()
      cloudGet<Backup>('u').then((b) => {
        const now = signature(collect())
        if (!alive || !b || b.t <= (useApp.getState().settings.syncAt ?? 0) || signature(b) === now) return
        // Yanıt beklenirken yapılan değişiklik de korunur
        if (dirty || now !== pushed) schedule()
        else if (!alreadyApplied(b)) apply(b, syncCode())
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
