import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUp, ChevronsDownUp, Maximize2, Trash2 } from 'lucide-react'
import { ActionType, CandleType, DomPosition, OverlayMode, TooltipShowRule, YAxisType, dispose, init, registerIndicator, utils, type Chart, type OverlayCreate } from 'klinecharts'
import type { Candle, CandleKind, Timeframe } from '../types'
import { TF_LABEL } from '../types'
import { NoCandles, closeOnly } from '../adapters/closes'
import { recall, remember } from '../lib/candleCache'
import { MarketRouter } from '../adapters/MarketRouter'
import { useApp } from '../store/app'
import { useReplay } from '../store/replay'
import { heikinAshi, isDelayed, mergeCandle, mergeTail, fmt } from '../lib/candles'
import { COMPARE_COLORS, COMPARE_SLOTS, DARK, drawingStyles, extOf, lineStyle, MAIN_PANE_INDICATORS, setupKline } from '../lib/klineSetup'
import { paneApis } from '../lib/chartRegistry'
import { loadDrawings, saveDrawings, type SavedDrawing } from '../lib/drawings'
import DrawingMenu, { ObjectTree, type DrawingInfo, type DrawingOps } from './DrawingMenu'
import TouchDraw, { TOOL_POINTS } from './TouchDraw'
import EditHandles from './EditHandles'
import type { DrawingEdit } from './DrawingSettings'
import { TOOL_LABEL } from './DrawingToolbar'
import { alertTf, useAlerts } from '../store/alerts'
import { displayName, getSymbol } from '../data/symbols'
import { usePine } from '../store/pine'
import { MOBILE } from '../hooks/useIsMobile'
import { marketOpen } from '../lib/market'
import { positionsOf, usePortfolio } from '../store/portfolio'
import { LINE_PALETTE } from '../lib/indicators'
import { PINE_PREFIX, runPine, type PineResult } from '../lib/pine'

const GROUP = 'drawings'
const TEXT_TOOLS = ['kotText', 'simpleAnnotation', 'simpleTag']
const view = (l: Candle[]) => (useApp.getState().candleKind === 'heikin' ? heikinAshi(l) : l)
const precisionOf = (p = 1) => (p < 1 ? 6 : p < 10 ? 4 : 2)
const DEFAULT_BAR = 8
const PAN_START = 12
const MIN_PANE = 30
const PANE_HEIGHT = 90
const RETRY_MS = 12_000

type PineRows = Map<number, Record<string, number>>

function pineRows(r: PineResult): PineRows {
  const rows: PineRows = new Map()
  r.plots.forEach((p, i) => p.values.forEach((v, t) => rows.set(t, { ...rows.get(t), [`p${i}`]: v })))
  return rows
}

interface YAxisInternal {
  getRange: () => { from: number; to: number; range: number }
  setRange: (r: Record<string, number>) => void
  convertToRealValue: (v: number) => number
  setAutoCalcTickFlag: (f: boolean) => void
}
interface ChartInternal {
  getDrawPaneById: (id: string) => { getAxisComponent: () => YAxisInternal } | null
  adjustPaneViewport: (...flags: boolean[]) => void
}

const CANDLE_STYLE: Record<CandleKind, object> = {
  candle: { type: CandleType.CandleSolid },
  heikin: { type: CandleType.CandleSolid },
  hollow: { type: CandleType.CandleUpStroke },
  line: { type: CandleType.Area, area: { lineColor: '#2962ff', lineSize: 2, backgroundColor: [{ offset: 0, color: 'rgba(0,0,0,0)' }, { offset: 1, color: 'rgba(0,0,0,0)' }] } },
  area: { type: CandleType.Area, area: { lineColor: '#2962ff', lineSize: 2, backgroundColor: [{ offset: 0, color: 'rgba(41,98,255,0.01)' }, { offset: 1, color: 'rgba(41,98,255,0.35)' }] } },
}

export default function ChartPane({ index, multi }: { index: number; multi?: boolean }) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<Chart | null>(null)
  const raw = useRef<Candle[]>([])
  /** Oynatma sırasında gelen tam liste; oynatma bitince uygulanır. */
  const held = useRef<Candle[] | null>(null)
  const ids = useRef(new Set<string>())
  const indis = useRef(new Map<string, string>())
  const hover = useRef<number | null>(null)
  const restoring = useRef(false)
  const symRef = useRef('')
  const pendingFit = useRef<number | null>(null)
  const hidden = useRef(new Set<string>())
  const pinePanes = useRef(new Map<string, string>())
  const redoStack = useRef<SavedDrawing[]>([])
  const prevConfig = useRef(useApp.getState().indicatorConfig)
  const pivotDaily = useRef<Candle[]>()
  const brushPath = useRef<{ x: number; y: number }[] | null>(null)
  const [brush, setBrush] = useState(false)
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading')
  const [lastClose, setLastClose] = useState<number>()
  const [failure, setFailure] = useState('')
  /** Ekrandaki mumlar cihazdaki kayıttan geliyorsa kayıt zamanı; canlı veri gelince null. */
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [axis, setAxis] = useState({ width: 0, height: 0 })
  const [panes, setPanes] = useState<{ name: string; pane: string; top: number; height: number }[]>([])
  const paneDrag = useRef<number | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [tree, setTree] = useState(false)
  const [, bump] = useState(0)
  const hiddenIds = useRef(new Set<string>())
  /** Çizim → gösterileceği zaman dilimleri (kayıt yoksa hepsinde görünür). */
  const tfsOf = useRef(new Map<string, string[]>())
  const tfRef = useRef('')
  const [touch, setTouch] = useState<{ name: string; data?: string } | null>(null)
  const drawing = useRef(false)
  const selRef = useRef<string | null>(null)
  selRef.current = sel
  const dragY = useRef<number | null>(null)
  const symbol = useApp((s) => s.panes[index])
  const tf = useApp((s) => s.tf)
  const ccy = useApp((s) => s.ccy)
  const kind = useApp((s) => s.candleKind)
  const log = useApp((s) => s.logScale)
  const percent = useApp((s) => s.percentScale)
  const look = useApp((s) => s.look)
  const indicators = useApp((s) => s.indicators)
  const indicatorConfig = useApp((s) => s.indicatorConfig)
  const compare = useApp((s) => s.compare)
  const magnet = useApp((s) => s.magnet)
  const visible = useApp((s) => s.drawingsVisible)
  const isActive = useApp((s) => s.active === index)
  const quote = useApp((s) => s.prices[symbol])
  const snapshotAt = useApp((s) => s.snapshotAt)
  const note = useApp((s) => s.notes[symbol])
  const pineScripts = usePine((s) => s.scripts)
  const pineDraft = usePine((s) => s.draft)
  const txs = usePortfolio((s) => s.txs)
  const position = useMemo(() => positionsOf(txs.filter((t) => t.symbol === symbol)).find((p) => p.qty > 0), [txs, symbol])
  const shownCcy = MarketRouter.currencyOf(symbol, ccy)
  const converted = shownCcy !== getSymbol(symbol).currency
  symRef.current = converted ? `${symbol}:${shownCcy}` : symbol
  tfRef.current = tf
  const coarse = useMemo(() => window.matchMedia('(pointer: coarse)').matches, [])
  const shown = (id: string) => useApp.getState().drawingsVisible && !hiddenIds.current.has(id) && (tfsOf.current.get(id)?.includes(tfRef.current) ?? true)

  const save = () => {
    const c = chart.current
    if (!c || restoring.current) return
    const list = [...ids.current].flatMap((id) => {
      const o = c.getOverlayById(id)
      return o ? [{ name: o.name, points: o.points.map((p) => ({ timestamp: p.timestamp ?? 0, value: p.value ?? 0 })), extendData: o.extendData, styles: o.styles, lock: o.lock || undefined, hidden: hiddenIds.current.has(id) || undefined, zLevel: o.zLevel || undefined, tfs: tfsOf.current.get(id) }] : []
    })
    saveDrawings(symRef.current, list)
  }

  const create = (o: Partial<OverlayCreate> & { name: string; hidden?: boolean; tfs?: string[] }) => {
    const { magnet: m, drawColor, drawSize } = useApp.getState()
    const { hidden, tfs, ...rest } = o
    drawing.current = !rest.points?.length
    const id = chart.current?.createOverlay({
      ...rest,
      styles: rest.styles ?? (drawingStyles(drawColor, drawSize) as never),
      groupId: GROUP,
      mode: m ? OverlayMode.StrongMagnet : OverlayMode.Normal,
      visible: false,
      onDrawEnd: () => ((drawing.current = false), save(), false),
      onPressedMoveEnd: () => (save(), false),
      onRemoved: (e) => ((drawing.current = false), ids.current.delete(e.overlay.id), hiddenIds.current.delete(e.overlay.id), tfsOf.current.delete(e.overlay.id), setSel((x) => (x === e.overlay.id ? null : x)), save(), false),
      onSelected: (e) => (setSel(e.overlay.id), false),
      onDeselected: (e) => (setSel((x) => (x === e.overlay.id ? null : x)), false),
    })
    if (typeof id !== 'string') return
    ids.current.add(id)
    if (hidden) hiddenIds.current.add(id)
    if (tfs) tfsOf.current.set(id, tfs)
    chart.current?.overrideOverlay({ id, visible: shown(id) })
  }

  /** Seçili (veya verilen) çizim üzerindeki işlemler: araç çubuğu, menü ve nesne ağacı bunları kullanır. */
  const infoOf = (id: string): DrawingInfo | undefined => {
    const o = chart.current?.getOverlayById(id)
    const line = (o?.styles as { line?: { color?: string; size?: number; style?: string } } | null)?.line
    return o ? { id, label: TOOL_LABEL[o.name] ?? o.name, locked: o.lock, hidden: hiddenIds.current.has(id), color: line?.color ?? useApp.getState().drawColor, size: line?.size ?? 1, dashed: line?.style === 'dashed', ext: extOf(o.name, o.extendData) } : undefined
  }
  const drawingOps: DrawingOps = {
    style: (p) => {
      const cur = sel && infoOf(sel)
      if (!cur) return
      const next = { ...cur, ...p }
      const base = drawingStyles(next.color, next.size)
      chart.current?.overrideOverlay({ id: cur.id, styles: { ...base, line: { ...base.line, style: next.dashed ? 'dashed' : 'solid', dashedValue: [6, 4] } } as never })
      save()
      bump((n) => n + 1)
    },
    remove: (id = sel ?? '') => void chart.current?.removeOverlay(id),
    extend: (side) => {
      const cur = sel && infoOf(sel)
      if (!cur || !cur.ext) return
      chart.current?.overrideOverlay({ id: cur.id, extendData: { ...cur.ext, [side]: !cur.ext[side] } })
      save()
      bump((n) => n + 1)
    },
    clone: () => {
      const o = sel ? chart.current?.getOverlayById(sel) : null
      if (!o) return
      // Kopya, ayırt edilebilsin diye biraz yukarı kaydırılır
      create({ name: o.name, extendData: o.extendData, styles: o.styles as never, points: o.points.map((p) => ({ timestamp: p.timestamp, value: (p.value ?? 0) * 1.01 })) })
      save()
    },
    toggleLock: (id = sel ?? '') => {
      const o = chart.current?.getOverlayById(id)
      if (!o) return
      chart.current?.overrideOverlay({ id, lock: !o.lock })
      save()
      bump((n) => n + 1)
    },
    toggleHidden: (id = sel ?? '') => {
      const h = hiddenIds.current
      h[h.has(id) ? 'delete' : 'add'](id)
      chart.current?.overrideOverlay({ id, visible: shown(id) })
      save()
    },
    order: (front) => {
      const levels = [...ids.current].map((id) => chart.current?.getOverlayById(id)?.zLevel ?? 0)
      if (sel) chart.current?.overrideOverlay({ id: sel, zLevel: front ? Math.max(0, ...levels) + 1 : Math.min(0, ...levels) - 1 })
      save()
    },
    alarm: () => {
      const o = sel ? chart.current?.getOverlayById(sel) : null
      const [a, b] = [o?.points[0], o?.points[1]]
      const at = raw.current[raw.current.length - 1]?.timestamp
      if (!a?.value || converted) return 'Bu çizim için alarm kurulamıyor'
      // Eğik çizgide alarm, çizginin son mumdaki seviyesine kurulur (seviye sonradan kendiliğinden güncellenmez)
      const sloped = b?.value !== undefined && b.timestamp && a.timestamp && b.timestamp !== a.timestamp && b.value !== a.value && at
      const level = sloped ? a.value + ((b.value! - a.value) * (at - a.timestamp!)) / (b.timestamp! - a.timestamp!) : a.value
      useAlerts.getState().add({ symbol, tf: alertTf(tf), op: 'AND', conds: [{ kind: 'touch', value: +level.toPrecision(6) }], notify: { app: true, tg: true } })
      return `Alarm kuruldu: ${fmt(level)}${sloped ? ' (çizginin bugünkü seviyesi)' : ''}`
    },
    list: () => [...ids.current].flatMap((id) => infoOf(id) ?? []),
  }
  const drawingEdit: DrawingEdit = {
    detail: () => {
      const o = sel ? chart.current?.getOverlayById(sel) : null
      return { points: (o?.points ?? []).map((p) => ({ timestamp: p.timestamp ?? 0, value: p.value ?? 0 })), text: o && TEXT_TOOLS.includes(o.name) ? String(o.extendData ?? '') : undefined, tfs: sel ? tfsOf.current.get(sel) : undefined }
    },
    style: drawingOps.style,
    setPoints: (points) => (sel && chart.current?.overrideOverlay({ id: sel, points }), save()),
    setText: (t) => (sel && chart.current?.overrideOverlay({ id: sel, extendData: t }), save()),
    setTfs: (t) => {
      if (!sel) return
      if (t) tfsOf.current.set(sel, t)
      else tfsOf.current.delete(sel)
      chart.current?.overrideOverlay({ id: sel, visible: shown(sel) })
      save()
    },
    makeDefault: () => {
      const cur = sel && infoOf(sel)
      if (cur) useApp.getState().set({ drawColor: cur.color, drawSize: cur.size })
    },
  }

  const internal = () => chart.current as unknown as ChartInternal | null
  const yAxis = () => internal()?.getDrawPaneById('candle_pane')?.getAxisComponent()
  const scalePrice = (f: number) => {
    const y = yAxis()
    if (!y) return
    const { from, to, range } = y.getRange()
    // Aşırı dar/geniş ölçekte kütüphanenin eksen hesabı sonsuz döngüye girip ekranı dondurur
    const next = range * f
    const size = Math.max(Math.abs(from), Math.abs(to), 1e-6)
    if (!isFinite(next) || next < size * 1e-5 || next > size * 1e4) return
    const d = (next - range) / 2
    const [realFrom, realTo] = [y.convertToRealValue(from - d), y.convertToRealValue(to + d)]
    y.setRange({ from: from - d, to: to + d, range: range * f, realFrom, realTo, realRange: realTo - realFrom })
    internal()?.adjustPaneViewport(false, true, true, true)
  }
  /** Fiyat eksenini `dy` piksel kadar kaydırır (ölçek değişmez); otomatik ölçekleme kapanır, "Oto" ile geri gelir. */
  const panPrice = (dy: number) => {
    const y = yAxis()
    const h = chart.current?.getSize('candle_pane', DomPosition.Main)?.height
    if (!y || !h) return
    const { from, to, range } = y.getRange()
    if (!isFinite(range) || range <= 0) return
    const d = (range * dy) / h
    const [realFrom, realTo] = [y.convertToRealValue(from + d), y.convertToRealValue(to + d)]
    y.setRange({ from: from + d, to: to + d, range, realFrom, realTo, realRange: realTo - realFrom })
    internal()?.adjustPaneViewport(false, true, true, true)
  }
  const autoPrice = () => {
    yAxis()?.setAutoCalcTickFlag(true)
    internal()?.adjustPaneViewport(false, true, true, true)
  }
  const measure = () => {
    const c = chart.current
    const s = c?.getSize('candle_pane', DomPosition.YAxis)
    if (s) setAxis((a) => (a.width === s.width && a.height === s.height ? a : { width: s.width, height: s.height }))
    if (!c) return
    // Alt bölmeler: sürükleme tutamaçları ve bölme düğmeleri bu konumlara yerleştirilir
    const subs = [...indis.current, ...pinePanes.current].filter(([, pane]) => pane !== 'candle_pane').flatMap(([name, pane]) => {
      const b = c.getSize(pane, DomPosition.Root)
      return b ? [{ name, pane, top: b.top, height: b.height }] : []
    }).sort((a, b) => a.top - b.top)
    setPanes((prev) => (JSON.stringify(prev) === JSON.stringify(subs) ? prev : subs))
  }
  /** Bölmeyi `dy` kadar büyütür/küçültür; üstündeki de alt bölmeyse o ters yönde değişir (ana grafik kalanı alır). */
  const resizePane = (i: number, dy: number) => {
    const c = chart.current
    const [cur, above] = [panes[i], panes[i - 1]]
    if (!c || !cur) return
    const next = Math.max(MIN_PANE, cur.height - dy)
    if (above) c.setPaneOptions({ id: above.pane, height: Math.max(MIN_PANE, above.height + (cur.height - next)) })
    c.setPaneOptions({ id: cur.pane, height: next })
    measure()
  }
  const setPaneHeight = (pane: string, height: number) => {
    chart.current?.setPaneOptions({ id: pane, height })
    measure()
  }
  const removePane = (name: string) => {
    if (!name.startsWith(PINE_PREFIX)) return useApp.getState().toggleIndicator(name)
    const pine = usePine.getState()
    const script = name.slice(PINE_PREFIX.length)
    if (pine.draft?.name === script) pine.setDraft(null)
    else pine.toggle(script)
  }
  const applyFit = () => {
    const c = chart.current
    const ms = pendingFit.current
    if (!c || ms === null) return
    pendingFit.current = null
    const list = c.getDataList()
    const from = (list.at(-1)?.timestamp ?? 0) - ms
    const bars = Math.max(10, list.filter((k) => k.timestamp >= from).length)
    const width = c.getSize('candle_pane', DomPosition.Main)?.width ?? 600
    c.setBarSpace(Math.min(50, Math.max(1, (width - 60) / bars)))
    c.scrollToRealTime()
    autoPrice()
  }

  const restore = () => {
    const c = chart.current
    if (!c) return
    restoring.current = true
    ids.current.clear()
    hiddenIds.current.clear()
    tfsOf.current.clear()
    setSel(null)
    c.removeOverlay({ groupId: GROUP })
    loadDrawings(symRef.current).forEach((d) => create(d as Partial<OverlayCreate> & { name: string }))
    restoring.current = false
  }

  useEffect(() => {
    setupKline()
    const c = init(el.current!, { styles: DARK, locale: 'tr-TR' })!
    chart.current = c
    c.subscribeAction(ActionType.OnCrosshairChange, (d) => {
      hover.current = (d as { dataIndex?: number }).dataIndex ?? null
    })
    c.subscribeAction(ActionType.OnTooltipIconClick, (d) => {
      const { indicatorName: name, iconId, paneId } = d as { indicatorName: string; iconId: string; paneId: string }
      const st = useApp.getState()
      const slot = COMPARE_SLOTS.indexOf(name)
      if (iconId === 'settings') return slot < 0 && st.set({ editIndicator: name })
      if (iconId === 'close' && name.startsWith(PINE_PREFIX)) {
        const pine = usePine.getState()
        const script = name.slice(PINE_PREFIX.length)
        return pine.draft?.name === script ? pine.setDraft(null) : pine.toggle(script)
      }
      if (iconId === 'visible') {
        hidden.current[hidden.current.has(name) ? 'delete' : 'add'](name)
        return c.overrideIndicator({ name, visible: !hidden.current.has(name) }, paneId)
      }
      if (slot >= 0) {
        const s = st.compare.filter((x) => x !== symRef.current.split(':')[0])[slot]
        if (s) st.toggleCompare(s)
      } else st.toggleIndicator(name)
    })
    // İki parmakla yakınlaştırma. Kütüphanenin kendi işleyicisi, ikinci parmak değmeden önce ilk parmak biraz oynarsa
    // hareketi iptal ediyor (telefonda neredeyse her zaman). Bu yüzden iki parmak olayları yakalama aşamasında burada işlenir
    // ve kütüphaneye iletilmez; hareket bitene kadar kalan tek parmağın kaydırma yapması da engellenir.
    // Dinleyici, fiyat cetveli şeridini de kapsayan üst kapsayıcıya bağlanır: ikinci parmak cetvele değse de hareket algılanır
    const host = el.current!.parentElement!
    let pinch: { dist: number } | null = null
    let swallow = false
    let pan: { y: number; on: boolean; inMain: boolean } | null = null
    const span = (t: TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY)
    const onTouch = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        const d = span(e.touches)
        if (pinch && e.type === 'touchmove' && d > 0 && pinch.dist > 0) {
          const box = el.current!.getBoundingClientRect()
          c.zoomAtCoordinate(d / pinch.dist, { x: (e.touches[0].clientX + e.touches[1].clientX) / 2 - box.left, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 - box.top }, 0)
        }
        pinch = { dist: d }
        swallow = true
        e.preventDefault()
        e.stopPropagation()
        return
      }
      pinch = null
      // Sistem hareketi (bildirim paneli, uygulama geçişi) bitiş olayını yutarsa engel takılı kalmasın
      if (e.type === 'touchstart') swallow = false
      // Tek parmak: yatay kaydırmayı kütüphane yapar; dikey hareket fiyat ekseninde serbest kaydırmaya çevrilir.
      // Çizim yapılırken veya bir çizim seçiliyken devreye girmez.
      const t = e.touches[0]
      if (e.type === 'touchstart' && t) pan = { y: t.clientY, on: false, inMain: t.clientY - el.current!.getBoundingClientRect().top < (c.getSize('candle_pane', DomPosition.Main)?.height ?? 0) }
      else if (e.type === 'touchmove' && t && pan?.inMain && !swallow && !drawing.current && !selRef.current) {
        const dy = t.clientY - pan.y
        if (pan.on || Math.abs(dy) > PAN_START) {
          panPrice(pan.on ? dy : dy - Math.sign(dy) * PAN_START)
          pan = { ...pan, y: t.clientY, on: true }
        }
      } else if (e.touches.length === 0) pan = null
      if (e.touches.length === 0) swallow = false
      else if (swallow && e.type === 'touchmove') {
        e.preventDefault()
        e.stopPropagation()
      }
    }
    const noGesture = (e: Event) => e.preventDefault()
    const TOUCH = ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const
    TOUCH.forEach((t) => host.addEventListener(t, onTouch, { capture: true, passive: false }))
    host.addEventListener('gesturestart', noGesture)
    const ro = new ResizeObserver(() => (c.resize(), measure()))
    ro.observe(el.current!)
    paneApis.set(index, {
      draw: (name, data) => {
        if (name === 'kotBrush') return setBrush(true)
        const text = data ?? (TEXT_TOOLS.includes(name) ? window.prompt('Metin:') ?? '' : undefined)
        if (text === '') return
        // Dokunmatik ekranda noktalar, parmağın üstündeki imleçle yerleştirilir
        if (TOOL_POINTS[name] && window.matchMedia('(pointer: coarse)').matches) setTouch({ name, data: text })
        else create({ name, extendData: text })
      },
      clear: () => {
        ids.current.clear()
        c.removeOverlay({ groupId: GROUP })
        saveDrawings(symRef.current, [])
      },
      zoom: (f) => c.zoomAtCoordinate(f, { x: (c.getSize('candle_pane', DomPosition.Main)?.width ?? 0) / 2, y: 0 }, 150),
      scalePrice,
      autoPrice,
      toLatest: () => c.scrollToRealTime(200),
      reset: () => {
        c.setBarSpace(DEFAULT_BAR)
        c.scrollToRealTime()
        autoPrice()
      },
      tree: () => setTree(true),
      undo: () => {
        const last = [...ids.current].at(-1)
        const o = last ? c.getOverlayById(last) : null
        if (!last || !o) return
        redoStack.current.push({ name: o.name, points: o.points.map((p) => ({ timestamp: p.timestamp ?? 0, value: p.value ?? 0 })), extendData: o.extendData, styles: o.styles })
        c.removeOverlay(last)
      },
      redo: () => {
        const d = redoStack.current.pop()
        if (!d) return
        create(d as Partial<OverlayCreate> & { name: string })
        save()
      },
      goTo: (timestamp) => c.scrollToTimestamp(timestamp, 200),
      screenshot: () => {
        const a = document.createElement('a')
        a.href = c.getConvertPictureUrl(true, 'png', useApp.getState().look.bg)
        a.download = `${displayName(symRef.current.replace(':', '_'))}_${useApp.getState().tf}.png`
        a.click()
      },
      candles: () => raw.current,
      markers: (list) => {
        c.removeOverlay({ groupId: 'kot-bt' })
        list.slice(-300).forEach((m) => {
          const color = m.buy ? '#26a69a' : '#ef5350'
          c.createOverlay({
            name: 'simpleAnnotation', groupId: 'kot-bt', lock: true, extendData: m.buy ? 'AL' : 'SAT', points: [{ timestamp: m.timestamp, value: m.price }],
            styles: { line: { color }, polygon: { color }, text: { color: '#ffffff', backgroundColor: color } },
          })
        })
      },
      indicatorInfo: (name) => {
        const pane = indis.current.get(name)
        const ind = pane ? (c.getIndicatorByPaneId(pane, name) as { calcParams: number[]; figures: { type?: string; title?: string }[] } | null) : null
        const lines = ind?.figures.filter((f) => f.type === 'line') ?? []
        return ind ? { params: ind.calcParams, lines: lines.length, titles: lines.map((f, i) => f.title?.replace(/[:\s]+$/, '') || `Çizgi ${i + 1}`) } : null
      },
      fit: (ms: number, next: Timeframe) => {
        pendingFit.current = ms
        if (useApp.getState().tf === next) applyFit()
        else useApp.getState().set({ tf: next })
      },
    })
    const unsubReplay = useReplay.subscribe((s, p) => {
      if (s.pane !== index) return
      if (!s.active && p.active && held.current) {
        raw.current = held.current
        held.current = null
      }
      const v = view(raw.current)
      if (s.active && !p.active) useReplay.getState().set({ length: v.length })
      else if (!s.active && p.active) c.applyNewData(v)
      else if (s.active && s.cursor !== p.cursor && s.cursor >= 0) {
        if (s.cursor === p.cursor + 1 && p.cursor >= 0) c.updateData(v[s.cursor])
        else c.applyNewData(v.slice(0, s.cursor + 1))
      }
    })
    return () => {
      unsubReplay()
      TOUCH.forEach((t) => host.removeEventListener(t, onTouch, { capture: true }))
      host.removeEventListener('gesturestart', noGesture)
      ro.disconnect()
      paneApis.delete(index)
      dispose(c)
    }
  }, [index])

  useEffect(() => {
    const c = chart.current!
    let alive = true
    let unsub = () => {}
    setStatus('loading')
    const rp = useReplay.getState()
    if (rp.active && rp.pane === index) rp.set({ active: false, playing: false, selecting: false, cursor: -1 })
    const daily = tf === '1d' || tf === '1w'
    c.setCustomApi({ formatDate: (dtf, ts, format) => utils.formatDate(dtf, ts, daily ? format.replace(' HH:mm', '') : format) })
    const key = `${symbol}|${tf}|${ccy}`
    let retry: ReturnType<typeof setTimeout> | undefined
    let painted = false
    const replaying = () => useReplay.getState().active && useReplay.getState().pane === index
    let subscribed = false
    let wait = RETRY_MS
    let gapAt = 0
    let gapWait = 8_000
    held.current = null
    const paint = (list: Candle[]) => {
      raw.current = list
      // Yeniden çizimde kullanıcının baktığı yer ve yarım kalan çizim korunur
      const range = painted ? c.getVisibleRange() : null
      const shownTo = range && range.to < c.getDataList().length ? c.getDataList()[range.to - 1]?.timestamp : undefined
      c.setPriceVolumePrecision(precisionOf(list.at(-1)?.close), 2)
      c.applyNewData(view(list))
      if (!painted) {
        c.removeOverlay({ groupId: 'kot-bt' })
        restore()
        autoPrice()
      }
      measure()
      applyFit()
      if (shownTo !== undefined) c.scrollToTimestamp(shownTo)
      painted = true
      setStatus(list.length ? 'ok' : 'error')
      setLastClose(list.at(-1)?.close)
    }
    /** Yeni mumları grafiğin konumunu bozmadan ekler; arada boşluk varsa false döner. */
    const extend = (tail: Candle[]) => {
      const m = mergeTail(raw.current, tail)
      if (!m) return false
      if (!m.fresh.length) return true
      raw.current = [...m.list.slice(0, -1), withQuote(m.list[m.list.length - 1])]
      setLastClose(raw.current[raw.current.length - 1].close)
      if (!replaying()) view(raw.current).slice(-m.fresh.length).forEach((k) => c.updateData(k))
      return true
    }
    const again = (ms: number) => {
      clearTimeout(retry)
      retry = setTimeout(() => {
        // Arka plandayken beklenir; öne gelince `wake` yeniden dener
        if (!document.hidden) void load()
      }, ms)
    }
    const load = (): Promise<void> => MarketRouter.getCandles(symbol, tf, ccy)
      .then((list) => {
        if (!alive) return
        clearTimeout(retry)
        retry = undefined
        const late = isDelayed(list)
        if (late) {
          // Canlı yanıt yolda olabilir: kısa süre sonra, gelmezse artan aralıkla yeniden denenir
          again(wait === RETRY_MS ? 2_500 : wait)
          wait = Math.min(wait * 2, 60_000)
        } else {
          wait = RETRY_MS
          void remember(key, list)
        }
        // Gecikmeli ve daha kısa liste, ekrandaki kayıttan yeni değilse kaydın yerini almaz
        const tip = raw.current[raw.current.length - 1]
        const keep = late && painted && tip && (list.at(-1)?.timestamp ?? 0) <= tip.timestamp
        if (!keep) {
          if (!late) setSavedAt(null)
          // Geçmiş aynıysa yalnızca yeni mumlar eklenir; daha eskiye uzanan liste baştan çizilir
          const old = raw.current[raw.current.length - 2]
          const from = painted && old ? list.findIndex((k) => k.timestamp === old.timestamp) : -1
          const same = from >= 0 && Math.abs(list[from].close / old.close - 1) < 1e-4 && list[0].timestamp >= raw.current[0].timestamp
          if (!same || list.length - from > 8 || !extend(list.slice(from))) {
            // Oynatma sırasında liste değişirse imleç başka tarihe kayar: çıkışta uygulanır
            if (replaying()) held.current = list
            else paint(list)
          }
        }
        const last = list.at(-1)
        const st0 = useApp.getState()
        if (last && !converted && !st0.prices[symbol]) st0.setPrices({ [symbol]: { price: last.close, change: 0 } })
        if (subscribed) return
        subscribed = true
        unsub = MarketRouter.subscribe(symbol, tf, (tail) => {
          if (extend(tail)) return void (gapWait = 8_000)
          // Arada boşluk var: tam liste istenir, düzelmezse istekler seyrekleşir
          if (Date.now() < gapAt) return
          gapAt = Date.now() + gapWait
          gapWait = Math.min(gapWait * 2, 120_000)
          void load()
        }, ccy, () => useApp.getState().active !== index)
      })
      .catch((e: unknown) => {
        if (!alive) return
        const text = e instanceof Error ? e.message : String(e)
        // Bağlantı hatasında artan aralıkla yeniden denenir; kaynakta olmayan veri için denenmez
        if (!(e instanceof NoCandles) && !/HTTP 404|veri yok/.test(text)) {
          again(wait)
          wait = Math.min(wait * 2, 60_000)
        }
        if (painted) return
        // Önceki sembolün mumları ekranda kalmasın
        raw.current = []
        c.applyNewData([])
        setFailure(text)
        setStatus('error')
      })
    setSavedAt(null)
    void recall(key).then((hit) => {
      if (!alive || painted || !hit) return
      paint(hit.list)
      setSavedAt(hit.at)
    })
    void load()
    const wake = () => {
      if (document.hidden || !retry) return
      clearTimeout(retry)
      retry = undefined
      wait = RETRY_MS
      void load()
    }
    window.addEventListener('online', wake)
    document.addEventListener('visibilitychange', wake)
    return () => {
      alive = false
      clearTimeout(retry)
      window.removeEventListener('online', wake)
      document.removeEventListener('visibilitychange', wake)
      unsub()
    }
  }, [symbol, tf, ccy, index, attempt])

  useEffect(() => {
    chart.current?.setStyles({ candle: CANDLE_STYLE[kind] })
    if (raw.current.length && !useReplay.getState().active) chart.current?.applyNewData(view(raw.current))
  }, [kind])

  useEffect(() => {
    chart.current?.setStyles({ yAxis: { type: compare.length || percent ? YAxisType.Percentage : log ? YAxisType.Log : YAxisType.Normal } })
  }, [log, percent, compare.length])

  useEffect(() => {
    const { up, down } = look
    const mobile = window.matchMedia(MOBILE).matches
    const tick = { tickText: { size: look.fontSize, color: look.axisText } }
    const line = (show: boolean) => ({ show, color: look.gridColor })
    chart.current?.setStyles({
      grid: { show: look.gridH || look.gridV, horizontal: line(look.gridH), vertical: line(look.gridV) },
      candle: {
        bar: { upColor: up, downColor: down, upBorderColor: up, downBorderColor: down, upWickColor: up, downWickColor: down },
        priceMark: { high: { show: look.highLow }, low: { show: look.highLow }, last: { show: look.priceLine, upColor: up, downColor: down } },
        tooltip: { showRule: !look.ohlc ? TooltipShowRule.None : mobile ? TooltipShowRule.FollowCross : TooltipShowRule.Always },
      },
      indicator: { tooltip: { showRule: look.indValues ? TooltipShowRule.Always : TooltipShowRule.None } },
      crosshair: { show: look.crosshair },
      xAxis: tick,
      yAxis: tick,
    })
    if (el.current) el.current.style.backgroundColor = look.bg
  }, [look])

  const configOf = (name: string) => {
    const cfg = useApp.getState().indicatorConfig[name]
    const lines = cfg?.colors?.map((color, i) =>
      cfg.hidden?.[i] ? lineStyle('transparent') : { ...lineStyle(color || LINE_PALETTE[i % LINE_PALETTE.length], cfg.sizes?.[i] ?? 1), style: cfg.dashed?.[i] ? 'dashed' : 'solid', dashedValue: [4, 4] })
    return {
      ...(name === 'PIVOT' ? { extendData: { daily: pivotDaily.current, levels: cfg?.extra } } : {}),
      // Telefonda hacim varsayılan olarak ortalamasız çizilir; yazılar çubukların üstüne binmez
      ...(cfg?.params?.length ? { calcParams: cfg.params } : name === 'VOL' && window.matchMedia(MOBILE).matches ? { calcParams: [] } : {}),
      ...(lines?.length ? { styles: { lines } as never } : {}),
    }
  }

  const syncIndicators = () => {
    const c = chart.current
    if (!c) return
    const st = useApp.getState()
    const want = st.indicators.filter((n) => st.indicatorConfig[n]?.tfs?.includes(st.tf) ?? true)
    indis.current.forEach((pane, name) => {
      if (!want.includes(name)) {
        c.removeIndicator(pane, name)
        indis.current.delete(name)
      }
    })
    // Alt bölmelerin sırası değiştiyse hepsi istenen sırayla yeniden oluşturulur
    const isSub = (n: string) => !MAIN_PANE_INDICATORS.includes(n)
    const [have, wanted] = [[...indis.current.keys()].filter(isSub), want.filter(isSub)]
    if (have.length === wanted.length && have.some((n, i) => n !== wanted[i])) {
      have.forEach((n) => (c.removeIndicator(indis.current.get(n)!, n), indis.current.delete(n)))
    }
    want.forEach((name) => {
      if (indis.current.has(name)) return
      const main = MAIN_PANE_INDICATORS.includes(name)
      const pane = c.createIndicator({ name, ...configOf(name) }, main, main ? { id: 'candle_pane' } : { height: PANE_HEIGHT })
      if (pane) indis.current.set(name, pane)
    })
  }

  useEffect(() => {
    syncIndicators()
    const id = setTimeout(measure, 100)
    return () => clearTimeout(id)
  }, [indicators])

  useEffect(() => {
    // Ayarı sıfırlanan indikatör yeniden oluşturulur; böylece varsayılan parametre ve renklerine döner
    const filled = (c?: object) => !!c && Object.values(c).some((v) => v !== undefined)
    indis.current.forEach((pane, name) => {
      if (!filled(prevConfig.current[name]) || filled(indicatorConfig[name])) return
      chart.current?.removeIndicator(pane, name)
      indis.current.delete(name)
    })
    prevConfig.current = indicatorConfig
    syncIndicators()
    indis.current.forEach((pane, name) => chart.current?.overrideIndicator({ name, ...configOf(name) }, pane))
    const id = setTimeout(measure, 100)
    return () => clearTimeout(id)
  }, [indicatorConfig, tf])

  // Portföyde bu sembolden pozisyon varsa maliyet çizgisi gösterilir ve fiyat değiştikçe kâr/zarar güncellenir
  useEffect(() => {
    const c = chart.current
    const id = `kot-pos-${index}`
    const last = raw.current.at(-1)
    if (!c || status !== 'ok' || !position || converted || !last) return void c?.removeOverlay(id)
    const price = quote?.price ?? last.close
    const pnl = (price - position.avg) * position.qty
    const sign = pnl >= 0 ? '+' : ''
    const data = {
      points: [{ timestamp: last.timestamp, value: position.avg }],
      extendData: {
        color: pnl >= 0 ? look.up : look.down,
        text: `Maliyet ${fmt(position.avg)} · ${fmt(position.qty, position.qty % 1 ? 4 : 0)} adet · K/Z ${sign}${fmt(pnl, 2)} (${sign}${fmt((price / position.avg - 1) * 100, 2)}%)`,
      },
    }
    if (c.getOverlayById(id)) c.overrideOverlay({ id, ...data })
    else c.createOverlay({ id, name: 'kotCost', groupId: 'kot-pos', lock: true, ...data })
  }, [position, status, quote?.price, converted, look, index])

  // Gün içi grafikte pivot dönemleri (ör. yıllık) için daha uzun geçmişli günlük mumlar yüklenir
  useEffect(() => {
    pivotDaily.current = undefined
    if (!indicators.includes('PIVOT') || status !== 'ok' || ['1d', '1w', '1M'].includes(tf)) return
    let alive = true
    MarketRouter.getCandles(symbol, '1d', ccy).then((list) => {
      const pane = indis.current.get('PIVOT')
      if (!alive || !pane) return
      pivotDaily.current = list
      chart.current?.overrideIndicator({ name: 'PIVOT', ...configOf('PIVOT') }, pane)
    }).catch(() => undefined)
    return () => {
      alive = false
    }
  }, [indicators, symbol, tf, ccy, status])

  useEffect(() => {
    const c = chart.current
    if (!c || status !== 'ok') return
    let alive = true
    COMPARE_SLOTS.forEach((n) => c.removeIndicator('candle_pane', n))
    compare.filter((s) => s !== symbol).forEach((s, i) => {
      MarketRouter.getCandles(s, tf, ccy)
        .then((list) => alive && c.createIndicator({ name: COMPARE_SLOTS[i], shortName: displayName(s), extendData: { list } }, true, { id: 'candle_pane' }))
        .catch(() => undefined)
    })
    return () => {
      alive = false
    }
  }, [compare, symbol, tf, ccy, status])

  useEffect(() => {
    const c = chart.current
    if (!c || status !== 'ok') return
    let alive = true
    const panes = pinePanes.current
    const shown = [...pineScripts.filter((s) => s.on && s.name !== pineDraft?.name), ...(pineDraft ? [pineDraft] : [])]
    const draw = () => shown.forEach((s) => {
      runPine(s.code, raw.current, s.inputs, tf).then((r) => {
        if (!alive || !r.plots.length) return
        const name = PINE_PREFIX + s.name
        const pane = panes.get(name)
        if (pane) return c.overrideIndicator({ name, extendData: pineRows(r) }, pane)
        registerIndicator({
          name, shortName: s.name, precision: 2,
          figures: r.plots.map((p, i) => ({ key: `p${i}`, title: `${p.title}: `, type: p.kind, ...(p.kind === 'bar' ? { baseValue: 0, styles: () => ({ color: p.color }) } : {}) })),
          calc: (list, ind) => list.map((k) => (ind.extendData as PineRows).get(k.timestamp) ?? {}),
        })
        const lines = r.plots.filter((p) => p.kind === 'line').map((p) => lineStyle(p.color, p.width))
        const created = c.createIndicator({ name, extendData: pineRows(r), styles: { lines } as never }, r.overlay, r.overlay ? { id: 'candle_pane' } : { height: 100 })
        if (created) panes.set(name, created)
        setTimeout(measure, 100)
      }).catch(() => undefined)
    })
    draw()
    const id = setInterval(draw, 60_000)
    return () => {
      alive = false
      clearInterval(id)
      panes.forEach((pane, name) => c.removeIndicator(pane, name))
      panes.clear()
    }
  }, [pineScripts, pineDraft, symbol, tf, ccy, status])

  useEffect(() => {
    chart.current?.overrideOverlay({ groupId: GROUP, mode: magnet ? OverlayMode.StrongMagnet : OverlayMode.Normal })
    ids.current.forEach((id) => chart.current?.overrideOverlay({ id, visible: shown(id) }))
  }, [visible, magnet])

  const onClick = () => {
    useApp.getState().setActive(index)
    const r = useReplay.getState()
    if (r.active && r.selecting && r.pane === index && hover.current !== null) r.set({ cursor: hover.current, selecting: false })
  }

  /** Açık piyasada son mumun kapanışı güncel fiyata eşitlenir: grafik, mum yoklamaları arasında da akar. */
  const withQuote = (k: Candle): Candle => {
    const q = useApp.getState().prices[symbol]
    if (!q || converted || !marketOpen(symbol)) return k
    return { ...k, close: q.price, high: Math.max(k.high, q.price), low: Math.min(k.low, q.price) }
  }
  useEffect(() => {
    const c = chart.current
    const tip = raw.current[raw.current.length - 1]
    if (!c || status !== 'ok' || !tip || (useReplay.getState().active && useReplay.getState().pane === index)) return
    const next = withQuote(tip)
    if (next.close === tip.close) return
    raw.current = mergeCandle(raw.current, next)
    setLastClose(next.close)
    c.updateData(view(raw.current).at(-1)!)
  }, [quote?.price, status])

  const brushEnd = () => {
    const c = chart.current
    const path = brushPath.current
    brushPath.current = null
    setBrush(false)
    setTouch(null)
    if (!c || !path || path.length < 2) return
    const pts = c.convertFromPixel(path, { paneId: 'candle_pane' }) as { timestamp?: number; value?: number }[]
    const first = pts[0]
    if (first?.timestamp === undefined || first.value === undefined) return
    const bar = c.getBarSpace()
    create({ name: 'kotBrush', points: [{ timestamp: first.timestamp, value: first.value }], extendData: path.map((p, i) => [(p.x - path[0].x) / bar, pts[i].value ?? first.value]) })
    save()
  }
  const brushMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const path = brushPath.current
    if (!path) return
    const r = e.currentTarget.getBoundingClientRect()
    const p = { x: e.clientX - r.left, y: e.clientY - r.top }
    const g = e.currentTarget.getContext('2d')
    const last = path[path.length - 1]
    if (g && last) {
      g.strokeStyle = useApp.getState().drawColor
      g.lineWidth = useApp.getState().drawSize
      g.beginPath()
      g.moveTo(last.x, last.y)
      g.lineTo(p.x, p.y)
      g.stroke()
    }
    path.push(p)
  }
  const open = marketOpen(symbol)
  const info = getSymbol(symbol)
  const delayed = snapshotAt !== null
  return (
    <div onClick={onClick} className={`relative flex flex-col min-h-0 min-w-0 bg-bg ${multi ? `border ${isActive ? 'border-acc/60' : 'border-transparent'}` : ''}`}>
      <div className="flex items-center gap-2 px-3 h-8 text-xs shrink-0">
        <span className="font-semibold text-txt">{displayName(symbol)}</span>
        {look.showStatus && <span className={`w-2 h-2 rounded-full shrink-0 ${open ? 'bg-up' : 'bg-mute'}`} title={open ? 'Piyasa açık' : 'Piyasa kapalı'} />}
        <span className="text-mute truncate">{look.showName && <span className="hidden sm:inline">{info.name} · </span>}{TF_LABEL[tf]} · {shownCcy}{closeOnly.has(symbol) && status === 'ok' && <span title="Geçmiş mumlar yalnızca kapanış fiyatından çizilir; bugünün mumu gerçek değerlerdir">{window.matchMedia(MOBILE).matches ? ' · kapanış' : ' · kapanış verisi'}</span>}</span>
        {compare.filter((s) => s !== symbol).map((s, i) => (
          <button key={s} className="whitespace-nowrap hover:line-through" style={{ color: COMPARE_COLORS[i] }} title="Karşılaştırmadan çıkar"
            onClick={(e) => (e.stopPropagation(), useApp.getState().toggleCompare(s))}>● {displayName(s)}</button>
        ))}
        {note && <span className="truncate text-yellow-300 max-w-[30%]" title={note}>📝 {note}</span>}
        {savedAt !== null && Date.now() - savedAt > 60_000 && <span className="text-mute whitespace-nowrap" title="Canlı veri bekleniyor; cihazdaki son kayıt gösteriliyor">⟳ {new Date(savedAt).toLocaleString('tr-TR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>}
        {delayed && savedAt === null && <span className="text-yellow-500 whitespace-nowrap" title="Proxy tanımlı değil: veriler periyodik anlık görüntüden gelir">⏱ gecikmeli · {new Date(snapshotAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</span>}
        {converted && lastClose !== undefined && <span className="ml-auto whitespace-nowrap tabular-nums">{fmt(lastClose, precisionOf(lastClose))} {shownCcy}</span>}
        {quote && !converted && (
          <span className={`ml-auto whitespace-nowrap ${quote.change >= 0 ? 'text-up' : 'text-down'}`} style={{ color: quote.change >= 0 ? look.up : look.down }}>
            {fmt(quote.price)}{look.showChange && ` ${quote.change >= 0 ? '+' : ''}${fmt(quote.price - quote.price / (1 + quote.change / 100), precisionOf(quote.price))} (${quote.change >= 0 ? '+' : ''}${fmt(quote.change, 2)}%)`}
          </span>
        )}
      </div>
      <div className="relative flex-1 min-h-0">
        <div ref={el} className="absolute inset-0" style={{ touchAction: 'none' }} />
        {panes.map((p, i) => {
          const max = Math.round((el.current?.clientHeight ?? 400) * 0.55)
          const above = panes[i - 1]
          return (
            <div key={p.pane}>
              <div className="absolute left-0 z-30 h-4 -mt-2 cursor-row-resize group/sep" style={{ top: p.top, right: axis.width, touchAction: 'none' }} title="Sürükle: bölme yüksekliği"
                onPointerDown={(e) => (e.currentTarget.setPointerCapture(e.pointerId), (paneDrag.current = e.clientY))}
                onPointerMove={(e) => {
                  if (paneDrag.current === null) return
                  resizePane(i, e.clientY - paneDrag.current)
                  paneDrag.current = e.clientY
                }}
                onPointerUp={() => (paneDrag.current = null)} onPointerCancel={() => (paneDrag.current = null)}>
                <div className="mx-auto mt-[7px] w-10 h-[3px] rounded bg-mute/50 group-hover/sep:bg-acc" />
              </div>
              <div className="absolute z-30 flex gap-0.5" style={{ top: p.top + 3, right: axis.width + 4 }}>
                {above && !p.name.startsWith(PINE_PREFIX) && !above.name.startsWith(PINE_PREFIX) && (
                  <button className="pane-btn" aria-label="Bölmeyi yukarı taşı" title="Yukarı taşı" onClick={() => useApp.getState().moveIndicator(p.name, above.name)}><ArrowUp size={12} /></button>
                )}
                <button className="pane-btn max-md:hidden" aria-label="Bölmeyi kaldır" title="Kaldır" onClick={() => removePane(p.name)}><Trash2 size={12} /></button>
                <button className="pane-btn max-md:hidden" aria-label={p.height <= MIN_PANE + 2 ? 'Bölmeyi aç' : 'Bölmeyi daralt'} title={p.height <= MIN_PANE + 2 ? 'Aç' : 'Daralt'}
                  onClick={() => setPaneHeight(p.pane, p.height <= MIN_PANE + 2 ? PANE_HEIGHT : MIN_PANE)}><ChevronsDownUp size={12} /></button>
                <button className="pane-btn" aria-label={p.height >= max - 2 ? 'Bölmeyi küçült' : 'Bölmeyi büyüt'} title={p.height >= max - 2 ? 'Küçült' : 'Büyüt'}
                  onClick={() => setPaneHeight(p.pane, p.height >= max - 2 ? PANE_HEIGHT : max)}><Maximize2 size={12} /></button>
              </div>
            </div>
          )
        })}
        {sel && infoOf(sel) && <DrawingMenu info={infoOf(sel)!} ops={drawingOps} edit={drawingEdit} onClose={() => setSel(null)} />}
        {sel && !touch && coarse && chart.current && !hiddenIds.current.has(sel) && <EditHandles key={sel} chart={chart.current} id={sel} magnet={magnet} onDone={() => (save(), bump((n) => n + 1))} />}
        {touch && chart.current && (
          <TouchDraw chart={chart.current} label={TOOL_LABEL[touch.name] ?? touch.name} need={TOOL_POINTS[touch.name]} magnet={magnet} color={useApp.getState().drawColor} onCancel={() => setTouch(null)}
            onDone={(points) => (create({ name: touch.name, extendData: touch.data, points }), save(), setTouch(null))} />
        )}
        {tree && <ObjectTree ops={drawingOps} onClose={() => setTree(false)} />}
        {brush && (
          <canvas
            className="absolute inset-0 z-20 w-full h-full cursor-crosshair" style={{ touchAction: 'none' }}
            ref={(cv) => cv && cv.width !== cv.clientWidth && ((cv.width = cv.clientWidth), (cv.height = cv.clientHeight))}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              const r = e.currentTarget.getBoundingClientRect()
              brushPath.current = [{ x: e.clientX - r.left, y: e.clientY - r.top }]
            }}
            onPointerMove={brushMove} onPointerUp={brushEnd} onPointerCancel={brushEnd}
          />
        )}
        <div
          className="absolute right-0 top-0 z-10 cursor-ns-resize" style={{ ...axis, touchAction: 'none' }} title="Sürükle: fiyat ölçeği · çift dokun: otomatik"
          onPointerDown={(e) => e.isPrimary && (e.currentTarget.setPointerCapture(e.pointerId), (dragY.current = e.clientY))}
          onPointerMove={(e) => {
            if (dragY.current === null) return
            scalePrice(Math.exp((e.clientY - dragY.current) * 0.006))
            dragY.current = e.clientY
          }}
          onPointerUp={() => (dragY.current = null)}
          onPointerCancel={() => (dragY.current = null)}
          onWheel={(e) => scalePrice(Math.exp(e.deltaY * 0.001))}
          onDoubleClick={autoPrice}
        />
      </div>
      {status === 'loading' && <div className="absolute inset-0 top-8 flex items-center justify-center text-mute text-sm pointer-events-none">Yükleniyor…</div>}
      {status === 'error' && (
        <div className="absolute inset-0 top-8 z-20 flex flex-col items-center justify-center gap-2 text-sm text-center px-4">
          <span className="text-mute">{/yalnızca/.test(failure) ? failure : 'Veri alınamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.'}</span>
          {/yalnızca/.test(failure) && <button className="btn bg-acc text-white px-4" onClick={(e) => (e.stopPropagation(), useApp.getState().set({ tf: '1d' }))}>Günlük grafiği aç</button>}
          <button className="btn border border-line" onClick={(e) => (e.stopPropagation(), setAttempt((n) => n + 1))}>Yeniden dene</button>
          {failure && !/yalnızca/.test(failure) && <span className="text-[10px] text-mute">Ayrıntı: {failure.slice(0, 80)}</span>}
        </div>
      )}
    </div>
  )
}
