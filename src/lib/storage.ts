import { createJSONStorage, type StateStorage } from 'zustand/middleware'

let frozen = false
/** Yedek geri yüklendikten sonra, sayfa yenilenene kadar hiçbir yazma eski veriyi geri getirmesin diye depoyu kilitler. */
export function freezeStorage() {
  frozen = true
  Storage.prototype.setItem = () => undefined
  Storage.prototype.removeItem = () => undefined
}
export const isFrozen = () => frozen

const last = new Map<string, string>()
const store: StateStorage = {
  getItem: (k) => localStorage.getItem(k),
  // Fiyat akışı her güncellemede kaydı tetikler; içerik değişmediyse diske yazılmaz. Depo doluysa uygulama çökmez.
  setItem: (k, v) => {
    if (last.get(k) === v) return
    try {
      localStorage.setItem(k, v)
      last.set(k, v)
    } catch {
      /* depo dolu veya kapalı: oturum bellekteki veriyle sürer */
    }
  },
  removeItem: (k) => (last.delete(k), localStorage.removeItem(k)),
}
export const safeStorage = <T>() => createJSONStorage<T>(() => store)
