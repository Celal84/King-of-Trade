import { Suspense, useEffect, useState } from 'react'
import { lazyPart, preloadParts } from './lib/lazy'
import TopBar from './components/TopBar'
import DrawingToolbar from './components/DrawingToolbar'
import ChartGrid from './components/ChartGrid'
import RightPanel from './components/RightPanel'
import ReplayBar from './components/ReplayBar'
import BottomBar from './components/BottomBar'
import MobileNav from './components/MobileNav'
import SymbolSearch from './components/SymbolSearch'
import { useApp } from './store/app'
import { useIsLandscapePhone, useIsMobile } from './hooks/useIsMobile'
import { usePriceFeed } from './hooks/usePriceFeed'
import { useAlertEngine } from './hooks/useAlertEngine'
import { useReplay } from './store/replay'
import { useCloudSync } from './lib/sync'
import { PINE_PREFIX } from './lib/pine'
import { usePortfolio } from './store/portfolio'
import { useAlerts } from './store/alerts'
import { isKnown } from './data/symbols'

const IndicatorMenu = lazyPart(() => import('./components/IndicatorMenu'))
const IndicatorSettings = lazyPart(() => import('./components/IndicatorSettings'))
const AlertsPanel = lazyPart(() => import('./components/AlertsPanel'))
const SettingsModal = lazyPart(() => import('./components/SettingsModal'))
const TxForm = lazyPart(() => import('./components/TxForm'))
const PineSettings = lazyPart(() => import('./components/PineEditor').then((m) => ({ default: m.PineSettings })))

type ModalKind = 'search' | 'compare' | 'indicators' | 'alerts' | 'settings' | null

export default function App() {
  const mobile = useIsMobile()
  const tools = useApp((s) => s.tools)
  const landscape = useIsLandscapePhone()
  const replay = useReplay((s) => s.active)
  const editIndicator = useApp((s) => s.editIndicator)
  const proxyDown = useApp((s) => s.proxyDown)
  const txForm = useApp((s) => s.txForm)
  const alertSymbol = useApp((s) => s.alertSymbol)
  const [modal, setModal] = useState<ModalKind>(null)
  const [drawer, setDrawer] = useState(false)
  const close = () => setModal(null)
  usePriceFeed()
  useAlertEngine()
  useCloudSync()
  useEffect(preloadParts, [])
  // Kripto kaldırıldı: eski kayıtlardaki tanınmayan semboller portföy ve alarmlardan bir kez ayıklanır
  useEffect(() => {
    const [pf, al] = [usePortfolio.getState(), useAlerts.getState()]
    if (pf.txs.some((t) => !isKnown(t.symbol))) usePortfolio.setState({ txs: pf.txs.filter((t) => isKnown(t.symbol)) })
    if (al.alerts.some((a) => !isKnown(a.symbol))) useAlerts.setState({ alerts: al.alerts.filter((a) => isKnown(a.symbol)) })
  }, [])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setModal('search')
      } else if (e.key === 'Escape') setModal(null)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])

  return (
    <div className="safe h-full flex flex-col bg-bg text-txt overflow-hidden">
      <TopBar mobile={mobile} onSearch={() => setModal('search')} onIndicators={() => setModal('indicators')} onCompare={() => setModal('compare')} onAlerts={() => setModal('alerts')} onSettings={() => setModal('settings')} onList={landscape ? () => setDrawer(!drawer) : undefined} />
      {proxyDown && (
        <button className="shrink-0 px-2 py-1 text-xs text-left bg-down/20 text-down" onClick={() => useApp.getState().set({ proxyDown: false })}>
          ⚠ Veri proxy’sine ulaşılamıyor; yedek kaynak kullanılıyor (veri gecikmeli olabilir). Kapatmak için dokunun.
        </button>
      )}
      {replay && <ReplayBar />}
      <div className="flex flex-1 min-h-0 relative">
        {tools && <DrawingToolbar />}
        <ChartGrid mobile={mobile} />
        {!mobile && <aside className="w-[340px] border-l border-line shrink-0"><RightPanel /></aside>}
        {mobile && drawer && (
          <div className={`absolute z-40 overflow-hidden shadow-2xl border-line ${landscape ? 'inset-y-0 right-0 w-[340px] max-w-[75%] border-l' : 'inset-0'}`}>
            <RightPanel onPick={() => setDrawer(false)} bare={!landscape} />
          </div>
        )}
      </div>
      {!(mobile && !landscape && drawer) && <BottomBar mobile={mobile} />}
      {mobile && !landscape && <MobileNav drawer={drawer} setDrawer={setDrawer} onAlerts={() => setModal('alerts')} onSettings={() => setModal('settings')} />}
      {modal === 'search' && <SymbolSearch onClose={close} />}
      {modal === 'compare' && <SymbolSearch onClose={close} compareMode />}
      <Suspense fallback={null}>
      {modal === 'indicators' && <IndicatorMenu onClose={close} />}
      {editIndicator && (editIndicator.startsWith(PINE_PREFIX)
        ? <PineSettings name={editIndicator.slice(PINE_PREFIX.length)} onClose={() => useApp.getState().set({ editIndicator: null })} />
        : <IndicatorSettings name={editIndicator} onClose={() => useApp.getState().set({ editIndicator: null })} />)}
      {(modal === 'alerts' || alertSymbol) && <AlertsPanel key={alertSymbol ?? 'list'} symbol={alertSymbol ?? undefined} onClose={() => (close(), useApp.getState().set({ alertSymbol: null }))} />}
      {modal === 'settings' && <SettingsModal onClose={close} />}
      {txForm && <TxForm draft={txForm} onClose={() => useApp.getState().set({ txForm: null })} />}
      </Suspense>
    </div>
  )
}
