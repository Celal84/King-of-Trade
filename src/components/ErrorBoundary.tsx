import { Component, type ReactNode } from 'react'

/** Beklenmeyen hatada boş/kilitli ekran yerine yeniden başlatma düğmesi gösterir. */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="h-full flex flex-col items-center justify-center gap-3 p-6 text-center text-sm">
        <b>Beklenmeyen bir hata oluştu</b>
        <p className="text-mute">Kayıtlı verileriniz duruyor.</p>
        <p className="text-mute text-xs break-all">{this.state.error.message}</p>
        <button className="btn border border-line" onClick={() => location.reload()}>Yeniden başlat</button>
      </div>
    )
  }
}
