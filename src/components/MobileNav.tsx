import { useState } from 'react'
import { Bell, CandlestickChart, FlaskConical, List, MoreHorizontal, PieChart, ScanSearch, Settings, TrendingUp, Wallet } from 'lucide-react'
import { MenuRow } from './Menu'
import { usePick, type PanelTab } from '../store/app'

interface Props {
  drawer: boolean
  setDrawer: (v: boolean) => void
  onAlerts: () => void
  onSettings: () => void
}
const MORE: PanelTab[] = ['fund', 'scan', 'test']

export default function MobileNav({ drawer, setDrawer, onAlerts, onSettings }: Props) {
  const { tab, set } = usePick('tab', 'set')
  const [more, setMore] = useState(false)
  const open = (t: PanelTab) => {
    set({ tab: t })
    setDrawer(true)
    setMore(false)
  }
  const item = (on: boolean, label: string, I: typeof List, onClick: () => void) => (
    <button className={`flex-1 flex flex-col items-center justify-center gap-1 text-[10px] ${on ? 'text-[#7ea0ff] font-medium' : 'text-mute'}`} onClick={onClick}>
      <I size={20} strokeWidth={on ? 2.2 : 1.8} />{label}
    </button>
  )
  return (
    <nav className="relative flex h-14 bg-panel border-t border-line shrink-0 z-40">
      {item(!drawer && !more, 'Grafik', CandlestickChart, () => (setDrawer(false), setMore(false)))}
      {item(drawer && tab === 'watch' && !more, 'Liste', List, () => open('watch'))}
      {item(drawer && tab === 'paper' && !more, 'Portföy', Wallet, () => open('paper'))}
      {item(drawer && tab === 'market' && !more, 'Piyasa', TrendingUp, () => open('market'))}
      {item(more || (drawer && MORE.includes(tab)), 'Daha', MoreHorizontal, () => setMore(!more))}
      {more && (
        <>
          <div className="fixed inset-0 bottom-14 bg-black/50" onClick={() => setMore(false)} />
          <div className="absolute inset-x-0 bottom-full bg-panel border-t border-line rounded-t-2xl py-2">
            <MenuRow icon={PieChart} on={drawer && tab === 'fund'} onClick={() => open('fund')}>Analiz <span className="text-mute text-[11px]">· teknik, temel, KAP</span></MenuRow>
            <MenuRow icon={ScanSearch} on={drawer && tab === 'scan'} onClick={() => open('scan')}>Tarama <span className="text-mute text-[11px]">· hisse bul</span></MenuRow>
            <MenuRow icon={FlaskConical} on={drawer && tab === 'test'} onClick={() => open('test')}>Strateji testi</MenuRow>
            <MenuRow icon={Bell} onClick={() => (setMore(false), onAlerts())}>Alarmlar</MenuRow>
            <MenuRow icon={Settings} onClick={() => (setMore(false), onSettings())}>Ayarlar</MenuRow>
          </div>
        </>
      )}
    </nav>
  )
}
