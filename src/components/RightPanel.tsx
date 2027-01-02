import { usePick, type PanelTab } from '../store/app'
import Watchlist from './Watchlist'
import { Suspense } from 'react'
import { lazyPart } from '../lib/lazy'

const Portfolio = lazyPart(() => import('./Portfolio'))
const Market = lazyPart(() => import('./Market'))
const Screener = lazyPart(() => import('./Screener'))
const Fundamentals = lazyPart(() => import('./Fundamentals'))
const StrategyTester = lazyPart(() => import('./StrategyTester'))

export const PANEL_TABS: [PanelTab, string][] = [['watch', 'İzleme'], ['market', 'Piyasa'], ['scan', 'Tarama'], ['fund', 'Analiz'], ['paper', 'Portföy'], ['test', 'Strateji']]

/** `bare`: telefonda sekme satırı gizlenir; gezinme alt çubuktan yapılır. */
export default function RightPanel({ onPick, bare }: { onPick?: () => void; bare?: boolean }) {
  const { tab, set } = usePick('tab', 'set')
  return (
    <div className="flex flex-col h-full min-h-0 bg-panel">
      {!bare && <div className="flex border-b border-line shrink-0">
        {PANEL_TABS.map(([k, l]) => <button key={k} className={`tab flex-1 px-1 ${tab === k ? 'tab-on' : ''}`} onClick={() => set({ tab: k })}>{l}</button>)}
      </div>}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <Suspense fallback={<p className="p-3 text-xs text-mute">Yükleniyor…</p>}>
        {tab === 'watch' && <Watchlist onPick={onPick} />}
        {tab === 'market' && <Market onPick={onPick} />}
        {tab === 'scan' && <Screener onPick={onPick} />}
        {tab === 'fund' && <Fundamentals />}
        {tab === 'paper' && <Portfolio onPick={onPick} />}
        {tab === 'test' && <StrategyTester />}
        </Suspense>
      </div>
    </div>
  )
}
