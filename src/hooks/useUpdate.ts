import { useEffect, useState } from 'react'
import { applyUpdate, latestVersion } from '../lib/update'

/** Yeni sürüm denetimi ve güncelleme (önbellek temizlenip yeniden yüklenir). */
export function useUpdate() {
  const [version, setVersion] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    latestVersion().then(setVersion).catch(() => undefined)
  }, [])
  const run = () => {
    setBusy(true)
    applyUpdate(version).finally(() => setBusy(false))
  }
  return { version, busy, run }
}
