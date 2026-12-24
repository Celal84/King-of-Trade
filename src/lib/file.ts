import { Capacitor } from '@capacitor/core'

/** Dosyayı paylaşım penceresiyle (telefon) veya indirerek verir; ikisi de yoksa içeriği panoya kopyalar. */
export async function shareFile(name: string, text: string, type: string): Promise<'saved' | 'copied' | 'cancelled'> {
  const file = new File([text], name, { type })
  if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return 'saved'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
    }
  }
  // Android uygulamasının tarayıcı bileşeni bağlantıyla indirmeyi desteklemez
  if (Capacitor.isNativePlatform()) {
    await navigator.clipboard.writeText(text)
    return 'copied'
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  return 'saved'
}
