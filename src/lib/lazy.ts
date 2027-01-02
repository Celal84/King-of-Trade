import { createElement, lazy, type ComponentType } from 'react'

const FLAG = 'kot:chunk'
const Missing = () =>
  createElement('div', { className: 'p-4 text-center text-xs space-y-2' },
    createElement('p', { className: 'text-mute' }, 'Bu ekran yüklenemedi. İnternet bağlantınızı kontrol edin.'),
    createElement('button', { className: 'btn border border-line', onClick: () => location.reload() }, 'Yeniden yükle'))
const loaders: (() => Promise<unknown>)[] = []

/** Ekran kodunu ilk kullanımda yükler. Yeni sürüm yayınlanınca eski parça sunucudan silinmiş olabilir: sayfa bir kez yenilenir. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function lazyPart<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  loaders.push(load)
  return lazy(() => load().then((m) => {
    sessionStorage.removeItem(FLAG)
    return m
  }, () => {
    // Yüklenemeyen ekran tüm uygulamayı düşürmez; yalnızca yerinde uyarı gösterir
    if (!navigator.onLine || sessionStorage.getItem(FLAG)) return { default: Missing as unknown as T }
    sessionStorage.setItem(FLAG, '1')
    location.reload()
    return new Promise<never>(() => undefined)
  }))
}

/** Açılıştan sonra boş zamanda diğer ekranlar da indirilir; ilk dokunuşta beklenmez. */
export function preloadParts() {
  setTimeout(() => void loaders.reduce((p, l) => p.then(l).catch(() => undefined), Promise.resolve() as Promise<unknown>), 4_000)
}
