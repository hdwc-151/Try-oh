import { BadgeDollarSign, Home, Images, Shirt, ShoppingBag, UserRound, Users, WandSparkles } from 'lucide-react'
import { startTransition, useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { appViewPaths, viewAvailable, type AppView } from '../../navigation'
import { t as tx } from '../../i18n'

export type SideNavigationSubItem = {
  id: string
  label: string
  /** Mục ứng với trang/tab đang mở (mục chỉ mở hộp thoại thì bỏ trống). */
  current?: boolean
  onSelect: () => void
}

type SideNavigationProps = {
  activeView: AppView
  historyCount: number
  selectedCount: number
  onViewChange: (view: AppView) => void
  /** Tính năng con của từng mục; mục không có thì nhấn là mở trang luôn. */
  subItems: Partial<Record<AppView, SideNavigationSubItem[]>>
}

type NavigationItem = {
  view: AppView
  label: string
  icon: typeof Home
}

const allNavigationItems: NavigationItem[] = [
  { view: 'feed', label: tx('Bảng tin'), icon: Home },
  { view: 'wardrobe', label: tx('Tủ đồ'), icon: Shirt },
  { view: 'fitting', label: tx('Phòng thử'), icon: WandSparkles },
  { view: 'outfits', label: tx('Bộ sưu tập'), icon: Images },
  { view: 'friends', label: tx('Bạn bè'), icon: Users },
  { view: 'koc', label: 'KOL/KOC', icon: BadgeDollarSign },
  { view: 'shop', label: tx('Cửa hàng'), icon: ShoppingBag },
  { view: 'profile', label: tx('Hồ sơ'), icon: UserRound },
]

// Kích thước khung con (px): khoảng cách tới thanh, bề rộng, bo góc, nửa chiều cao cổ nối.
const GAP = 20
const PANEL_WIDTH = 270
const PANEL_RADIUS = 28
const NECK_HALF = 15
/** Mép trên thấp nhất của khung con: ngay dưới header. */
const PANEL_MIN_TOP = 76

const shapeKeys = ['p', 'mid', 'half', 'top', 'bottom'] as const
type Shape = Record<typeof shapeKeys[number], number>
const emptyShape = (): Shape => ({ p: 0, mid: 0, half: 0, top: 0, bottom: 0 })

const prefersReducedMotion = () =>
  typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * Thanh điều hướng bên trái (từ lg trở lên). Rê chuột hoặc nhấn vào một mục thì khung tính năng con
 * phình ra từ thanh; thanh, cổ nối và khung là một đường SVG duy nhất nên viền và bóng liền nhau.
 */
export function SideNavigation({ activeView, historyCount, selectedCount, onViewChange, subItems }: SideNavigationProps) {
  // Mục của tính năng đang tắt (trang admin → Tính năng) không hiện trên menu.
  const navigationItems = allNavigationItems.filter((item) => viewAvailable(item.view))
  const itemCount = navigationItems.length
  const navigationView = activeView === 'settings' || activeView === 'plans' ? 'profile' : activeView
  const targetIndex = Math.max(0, navigationItems.findIndex((item) => item.view === navigationView))

  const navRef = useRef<HTMLElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const pathRef = useRef<SVGPathElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const bridgeRef = useRef<HTMLDivElement>(null)

  /* ---------- Khung con: hình liền từ thanh qua cổ nối ---------- */
  const [openView, setOpenView] = useState<AppView | null>(null)
  const openViewRef = useRef<AppView | null>(null)
  const pinnedRef = useRef(false)
  const timerRef = useRef(0)
  const pointerRef = useRef({ x: 0, dx: 0 })
  const shapeRef = useRef({ at: emptyShape(), speed: emptyShape(), to: emptyShape(), frame: 0, last: 0 })

  const drawShape = useCallback(() => {
    const rail = railRef.current
    const path = pathRef.current
    const panel = panelRef.current
    const bridge = bridgeRef.current
    if (!rail || !path || !panel || !bridge) return
    const rect = rail.getBoundingClientRect()
    if (!rect.width) return
    const { at } = shapeRef.current
    const left = rect.left + 0.5
    const right = rect.right - 0.5
    const top = rect.top + 0.5
    const bottom = rect.bottom - 0.5
    const radius = (right - left) / 2
    const p = Math.max(0, at.p)
    const closeRail = (corner: number) =>
      `V${bottom - corner}A${corner} ${corner} 0 0 1 ${right - corner} ${bottom}H${left + radius}A${radius} ${radius} 0 0 1 ${left} ${bottom - radius}V${top + radius}A${radius} ${radius} 0 0 1 ${left + radius} ${top}Z`

    if (p < 0.004) {
      path.setAttribute('d', `M${left + radius} ${top}H${right - radius}A${radius} ${radius} 0 0 1 ${right} ${top + radius}${closeRail(radius)}`)
      panel.style.visibility = 'hidden'
      bridge.style.display = 'none'
      return
    }

    const q = Math.min(1, p)
    const width = Math.min(PANEL_WIDTH, window.innerWidth - right - GAP - 8)
    const notch = (GAP * q) / 2
    const corner = PANEL_RADIUS * q
    const neckTop = at.mid - at.half * q
    const neckBottom = at.mid + at.half * q
    const panelLeft = right + 2 * notch
    const panelRight = panelLeft + width * p
    // Góc của thanh thu nhỏ khi cổ nối nằm sát đầu hoặc cuối thanh.
    const railTop = Math.max(2, Math.min(radius, neckTop - notch - top))
    const railBottom = Math.max(2, Math.min(radius, bottom - neckBottom - notch))
    const panelTop = Math.min(neckTop - notch - corner, at.mid + (at.top - at.mid) * q)
    const panelBottom = Math.max(neckBottom + notch + corner, at.mid + (at.bottom - at.mid) * q)
    path.setAttribute('d',
      `M${left + radius} ${top}H${right - railTop}A${railTop} ${railTop} 0 0 1 ${right} ${top + railTop}`
      + `V${neckTop - notch}A${notch} ${notch} 0 0 0 ${panelLeft} ${neckTop - notch}`
      + `V${panelTop + corner}A${corner} ${corner} 0 0 1 ${panelLeft + corner} ${panelTop}`
      + `H${panelRight - corner}A${corner} ${corner} 0 0 1 ${panelRight} ${panelTop + corner}`
      + `V${panelBottom - corner}A${corner} ${corner} 0 0 1 ${panelRight - corner} ${panelBottom}`
      + `H${panelLeft + corner}A${corner} ${corner} 0 0 1 ${panelLeft} ${panelBottom - corner}`
      + `V${neckBottom + notch}A${notch} ${notch} 0 0 0 ${right} ${neckBottom + notch}`
      + closeRail(railBottom))
    const height = `${panelBottom - panelTop}px`
    Object.assign(panel.style, { visibility: 'visible', left: `${panelLeft}px`, top: `${panelTop}px`, width: `${panelRight - panelLeft}px`, height })
    Object.assign(bridge.style, { display: 'block', left: `${right}px`, top: `${panelTop}px`, width: `${2 * notch}px`, height })
  }, [])

  const runShape = useCallback(() => {
    const shape = shapeRef.current
    if (prefersReducedMotion()) {
      Object.assign(shape.at, shape.to)
      drawShape()
      return
    }
    if (shape.frame) return
    const step = (now: number) => {
      const dt = Math.min(0.032, Math.max(0, now - shape.last) / 1000) / 4
      shape.last = now
      // Lò xo, hơi nảy nhẹ khi mở.
      for (let n = 0; n < 4; n += 1) {
        for (const key of shapeKeys) {
          const damping = key === 'p' && shape.to.p ? 33 : 41
          shape.speed[key] += ((shape.to[key] - shape.at[key]) * 420 - shape.speed[key] * damping) * dt
          shape.at[key] += shape.speed[key] * dt
        }
      }
      const moving = shapeKeys.some((key) => {
        const tolerance = key === 'p' ? 0.002 : 0.2
        return Math.abs(shape.to[key] - shape.at[key]) > tolerance || Math.abs(shape.speed[key]) > tolerance * 10
      })
      if (!moving) {
        Object.assign(shape.at, shape.to)
        shape.speed = emptyShape()
      }
      drawShape()
      shape.frame = moving ? requestAnimationFrame(step) : 0
    }
    shape.last = performance.now()
    shape.frame = requestAnimationFrame(step)
  }, [drawShape])

  /** Đặt đích của khung con theo mục đang mở. */
  const aimShape = useCallback((animate: boolean) => {
    const view = openViewRef.current
    const item = view && railRef.current?.querySelector<HTMLElement>(`[data-view="${view}"]`)
    const content = view && panelRef.current?.querySelector<HTMLElement>(`[data-panel="${view}"]`)
    if (!item || !content) return
    const shape = shapeRef.current
    const rect = item.getBoundingClientRect()
    const height = content.offsetHeight
    const top = Math.max(PANEL_MIN_TOP, Math.min(rect.top - 36, window.innerHeight - 12 - height))
    shape.to = { p: 1, mid: (rect.top + rect.bottom) / 2, half: NECK_HALF, top, bottom: top + height }
    if (shape.at.p < 0.02) shape.at = { ...shape.to, p: shape.at.p }
    if (animate) {
      runShape()
    } else {
      Object.assign(shape.at, shape.to)
      drawShape()
    }
  }, [drawShape, runShape])

  const openPanel = (view: AppView) => {
    window.clearTimeout(timerRef.current)
    if (dragRef.current.moved || openViewRef.current === view) return
    pinnedRef.current = false
    openViewRef.current = view
    setOpenView(view)
    aimShape(true)
  }
  const closePanel = useCallback(() => {
    window.clearTimeout(timerRef.current)
    pinnedRef.current = false
    if (!openViewRef.current) return
    openViewRef.current = null
    setOpenView(null)
    shapeRef.current.to.p = 0
    runShape()
  }, [runShape])
  const schedule = (action: () => void, delay: number) => {
    window.clearTimeout(timerRef.current)
    timerRef.current = window.setTimeout(action, delay)
  }
  const focusItem = (view: AppView | null) => {
    if (view) railRef.current?.querySelector<HTMLElement>(`[data-view="${view}"]`)?.focus({ preventScroll: true })
  }

  useLayoutEffect(() => {
    drawShape()
    const onResize = () => {
      drawShape()
      aimShape(false)
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [aimShape, drawShape, itemCount])

  useEffect(() => {
    const onPointerMove = (event: globalThis.PointerEvent) => {
      pointerRef.current = { x: event.clientX, dx: event.clientX - pointerRef.current.x }
    }
    const onPointerDown = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node && navRef.current?.contains(event.target))) closePanel()
    }
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    document.addEventListener('pointerdown', onPointerDown)
    return () => {
      window.removeEventListener('pointermove', onPointerMove)
      document.removeEventListener('pointerdown', onPointerDown)
    }
  }, [closePanel])

  useEffect(() => () => {
    window.clearTimeout(timerRef.current)
    cancelAnimationFrame(shapeRef.current.frame)
    shapeRef.current.frame = 0
  }, [])

  /* ---------- Kính trượt ---------- */
  const [floatIndex, setFloatIndex] = useState(targetIndex)
  const [isDroplet, setIsDroplet] = useState(false)
  const floatRef = useRef(targetIndex)
  const sliderRef = useRef<HTMLSpanElement>(null)
  // Vẽ thấu kính thẳng vào style mỗi frame; state chỉ đổi theo bước 0.1 để icon cập nhật mà không render lại 60 lần/giây.
  const paintLens = useCallback((index: number, sx = 1, sy = 1) => {
    floatRef.current = index
    const slider = sliderRef.current
    if (slider) slider.style.transform = `translate3d(0, ${index * 100}%, 0) scale(${sx}, ${sy})`
    const stepped = Math.round(index * 10) / 10
    setFloatIndex((current) => (current === stepped ? current : stepped))
  }, [])
  useLayoutEffect(() => {
    paintLens(floatRef.current)
  }, [paintLens])
  const animRafRef = useRef(0)
  const dragRef = useRef({ active: false, moved: false, pointerId: -1, startY: 0, startIndex: targetIndex, lastY: 0 })

  const animateLensTo = useCallback((destination: number) => {
    cancelAnimationFrame(animRafRef.current)
    const from = floatRef.current
    if (Math.abs(destination - from) < 0.005 || prefersReducedMotion()) {
      paintLens(destination)
      setIsDroplet(false)
      return
    }

    const duration = Math.min(440, 260 + Math.abs(destination - from) * 32)
    const startTime = performance.now()
    setIsDroplet(true)

    const tick = (now: number) => {
      const t = Math.min(1, Math.max(0, now - startTime) / duration)
      // Spring-like easeOutBack nhẹ
      const c1 = 1.25
      const c3 = c1 + 1
      const eased = 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2)
      const next = from + (destination - from) * eased

      // Hiệu ứng giọt kính lồi phồng lên nhẹ ở giữa quãng trượt
      const bell = Math.sin(t * Math.PI)
      paintLens(next, 1 + bell * 0.16, 1 - bell * 0.08)

      if (t < 1) {
        animRafRef.current = requestAnimationFrame(tick)
      } else {
        paintLens(destination)
        setIsDroplet(false)
      }
    }

    animRafRef.current = requestAnimationFrame(tick)
  }, [paintLens])

  useEffect(() => () => cancelAnimationFrame(animRafRef.current), [])

  const prevTargetRef = useRef(targetIndex)
  useEffect(() => {
    if (prevTargetRef.current !== targetIndex) {
      prevTargetRef.current = targetIndex
      if (!dragRef.current.active) animateLensTo(targetIndex)
    }
  }, [targetIndex, animateLensTo])

  const goTo = (view: AppView, index: number) => {
    prevTargetRef.current = index
    animateLensTo(index)
    startTransition(() => {
      onViewChange(view)
    })
  }

  const selectItem = (event: MouseEvent<HTMLAnchorElement>, view: AppView, index: number) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    if (dragRef.current.moved) {
      dragRef.current.moved = false
      return
    }
    if (pinnedRef.current && openViewRef.current === view) {
      closePanel()
      return
    }
    // So theo mục trên thanh: đang ở Cài đặt mà nhấn Hồ sơ thì vẫn về trang hồ sơ.
    if (activeView !== view) goTo(view, index)
    if (subItems[view]?.length) {
      openPanel(view)
      pinnedRef.current = true
    } else {
      closePanel()
    }
  }

  const onRailPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    cancelAnimationFrame(animRafRef.current)
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: event.pointerId,
      startY: event.clientY,
      startIndex: floatRef.current,
      lastY: event.clientY,
    }
  }

  const onRailPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.active || drag.pointerId !== event.pointerId) return
    const dy = event.clientY - drag.startY
    if (!drag.moved && Math.abs(dy) < 6) return

    if (!drag.moved) {
      drag.moved = true
      setIsDroplet(true)
      closePanel()
      event.currentTarget.setPointerCapture(event.pointerId)
    }

    const slot = sliderRef.current?.offsetHeight || 58
    const next = Math.max(0, Math.min(itemCount - 1, drag.startIndex + dy / slot))
    const speed = Math.abs(event.clientY - drag.lastY)
    drag.lastY = event.clientY

    paintLens(next, 1.15 - Math.min(0.06, speed * 0.004), 0.9 + Math.min(0.14, speed * 0.008))
  }

  const finishDrag = (event: PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag.active || drag.pointerId !== event.pointerId) return
    drag.active = false
    if (!drag.moved) {
      // Nhấn giữa lúc kính đang trượt làm chuyển động dừng lại: trượt nốt về mục đang chọn.
      animateLensTo(prevTargetRef.current)
      return
    }
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    const nearest = Math.max(0, Math.min(itemCount - 1, Math.round(floatRef.current)))
    const targetItem = navigationItems[nearest]
    if (targetItem && targetItem.view !== navigationView) goTo(targetItem.view, nearest)
    else animateLensTo(nearest)
    window.setTimeout(() => {
      dragRef.current.moved = false
    }, 0)
  }

  const onNavKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const open = openViewRef.current
    const inPanel = event.target instanceof Node && Boolean(panelRef.current?.contains(event.target))
    if (open && (event.key === 'Escape' || (event.key === 'ArrowLeft' && inPanel))) {
      event.preventDefault()
      if (event.key === 'Escape') closePanel()
      focusItem(open)
      return
    }
    if (inPanel) return
    if (event.key === 'ArrowRight') {
      const view = (event.target as HTMLElement).dataset.view as AppView | undefined
      if (!view || !subItems[view]?.length) return
      event.preventDefault()
      openPanel(view)
      pinnedRef.current = true
      const first = panelRef.current?.querySelector<HTMLElement>(`[data-panel="${view}"] button`)
      // Chờ khung hiện ra (visibility) rồi mới đặt con trỏ được.
      window.setTimeout(() => { if (openViewRef.current === view) first?.focus({ preventScroll: true }) }, 160)
      return
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const nextIndex = (targetIndex + (event.key === 'ArrowDown' ? 1 : -1) + itemCount) % itemCount
    const nextItem = navigationItems[nextIndex]
    if (!nextItem) return
    closePanel()
    goTo(nextItem.view, nextIndex)
    focusItem(nextItem.view)
  }

  return (
    <nav
      ref={navRef}
      className="app-side-nav hidden lg:block"
      style={{ '--nav-count': itemCount } as CSSProperties}
      aria-label={tx('Điều hướng chính')}
      onKeyDown={onNavKeyDown}
      onPointerLeave={(event) => { if (event.pointerType === 'mouse' && !pinnedRef.current) schedule(closePanel, 220) }}
      onBlur={(event) => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) closePanel() }}
    >
      <svg className="app-side-shape" aria-hidden="true">
        <path ref={pathRef} />
      </svg>

      <div
        ref={railRef}
        className="app-side-rail"
        onPointerDown={onRailPointerDown}
        onPointerMove={onRailPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <span ref={sliderRef} className={'app-nav-slider ' + (isDroplet ? 'is-droplet' : '')} aria-hidden="true" />
        {navigationItems.map((item, index) => {
          const Icon = item.icon
          const proximity = Math.max(0, 1 - Math.abs(index - floatIndex))
          const isActive = proximity > 0.55 || (!isDroplet && navigationView === item.view)
          const count = item.view === 'outfits' ? historyCount : item.view === 'fitting' ? selectedCount : 0
          const hasPanel = Boolean(subItems[item.view]?.length)
          return (
            <a
              key={item.view}
              href={appViewPaths[item.view]}
              data-view={item.view}
              // Hướng dẫn người mới: đã chọn món ở Tủ đồ thì chỉ vào Phòng thử.
              data-guide={item.view === 'fitting' && activeView === 'wardrobe' && selectedCount > 0 ? 'try-go' : undefined}
              onClick={(event) => selectItem(event, item.view, index)}
              onPointerEnter={(event) => {
                if (event.pointerType !== 'mouse' || dragRef.current.moved) return
                // Đang kéo chuột chéo sang khung con thì chờ lâu hơn, để lướt qua mục khác không đổi khung.
                schedule(() => (hasPanel ? openPanel(item.view) : closePanel()), openViewRef.current && pointerRef.current.dx > 0 ? 160 : 30)
              }}
              draggable={false}
              title={hasPanel ? undefined : item.label}
              aria-label={item.label}
              aria-current={navigationView === item.view ? 'page' : undefined}
              aria-expanded={hasPanel ? openView === item.view : undefined}
              className={
                'app-side-item transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6E4BF2] ' +
                (isActive
                  ? 'text-[#111114] dark:text-white'
                  : openView === item.view
                    ? 'text-[#111114]/80 dark:text-white/80'
                    : 'text-[#111114]/60 hover:text-[#111114]/80 dark:text-white/60 dark:hover:text-white/80')
              }
            >
              <span className="relative flex items-center justify-center">
                <Icon size={Math.round(20 + proximity * 2)} strokeWidth={isActive ? 2.35 : 1.75} aria-hidden="true" />
                {count > 0 && (
                  <span
                    className={
                      'absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold shadow-xs ' +
                      (isActive
                        ? 'bg-[#111114] text-white ring-2 ring-white/80 dark:bg-white dark:text-[#16171a] dark:ring-[#16171a]'
                        : 'bg-[#111114]/85 text-white ring-1 ring-white/70 dark:bg-white/90 dark:text-[#16171a] dark:ring-[#16171a]')
                    }
                  >
                    {count}
                  </span>
                )}
              </span>
            </a>
          )
        })}
      </div>

      {/* Lấp khe giữa thanh và khung con để chuột đi qua không làm khung đóng. */}
      <div ref={bridgeRef} className="fixed" style={{ display: 'none' }} onPointerEnter={() => window.clearTimeout(timerRef.current)} />
      <div ref={panelRef} className="fixed overflow-hidden" style={{ visibility: 'hidden' }} onPointerEnter={() => window.clearTimeout(timerRef.current)}>
        {navigationItems.map((item) => {
          const entries = subItems[item.view]
          if (!entries?.length) return null
          return (
            <div key={item.view} data-panel={item.view} role="group" aria-label={item.label} className={'app-side-panel ' + (openView === item.view ? 'is-open' : '')}>
              <p className="mb-3 px-3.5 font-display text-[26px] font-bold leading-tight tracking-tight text-ink" aria-hidden="true">{item.label}</p>
              {entries.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-current={entry.current ? 'page' : undefined}
                  onClick={() => {
                    focusItem(item.view)
                    closePanel()
                    entry.onSelect()
                  }}
                  className={
                    'block w-full rounded-[22px] px-4 py-2.5 text-left text-[15px] font-semibold leading-snug text-ink transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6E4BF2] ' +
                    (entry.current ? 'app-side-current' : 'hover:bg-black/[0.05] dark:hover:bg-white/[0.07]')
                  }
                >
                  {entry.label}
                </button>
              ))}
            </div>
          )
        })}
      </div>
    </nav>
  )
}
