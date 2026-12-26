import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { clamp, ease, prefersReducedMotion, scrollToElement, smooth, trackProgress } from '../motion'
import { useFrame } from '../frame-loop'
import { landingImage } from '../landing-images'
import { HERO_LOOKS } from '../landing-data'
import { useStage } from '../use-stage'
import { CurtainPlaceholder } from '../CurtainPlaceholder'
import { loadPrintFont } from '../print-font'
import type { SectionProps } from './section-props'
import { ArrowButton, Wordmark } from './parts'

const LOOKS = HERO_LOOKS.length
/** Phần đầu đoạn cuộn dành cho việc mở rèm, phần còn lại chia đều cho các bộ. */
const OPENING = 0.3
const LINKS = [['wardrobe', 'landing-wardrobe'], ['mix', 'landing-mix'], ['tryOn', 'landing-try-on']] as const

const jump = (id: string) => (event: MouseEvent) => {
  event.preventDefault()
  const section = document.getElementById(id)
  if (!section) return
  scrollToElement(section)
  // Phím Tab tiếp theo phải đi từ phần vừa tới, không quay lại thanh điều hướng.
  section.tabIndex = -1
  section.focus({ preventScroll: true })
}

export function HeroSection({ copy, mode, night, onFail, onEnter }: SectionProps & { onEnter: () => void }) {
  const track = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const picker = useRef<HTMLDivElement>(null)
  const pinLists = useRef<(HTMLUListElement | null)[]>([])
  const [look, setLook] = useState(0)
  const [settled, setSettled] = useState(false)
  const [ready, setReady] = useState(false)
  /** Bộ đang cuộn tới sau khi bấm nút, để bấm liên tiếp vẫn cộng dồn đúng. */
  const aim = useRef<{ look: number; until: number } | null>(null)
  const flat = mode === 'flat'

  const stage = useStage(canvas, {
    enabled: !flat, night, onFail,
    load: async element => {
      const [{ HeroStage }] = await Promise.all([import('../scenes/hero-stage'), loadPrintFont('fitsy')])
      return () => new HeroStage(element, HERO_LOOKS)
    },
  })

  useFrame((dt, time) => {
    const scene = stage.current
    if (!scene || !track.current) return
    const live = mode === 'live'
    const progress = live ? trackProgress(track.current) : 0
    return () => {
      const current = live ? clamp(Math.floor(((progress - OPENING) / (1 - OPENING)) * LOOKS), 0, LOOKS - 1) : look
      scene.open = live ? ease(clamp((progress - 0.01) / (OPENING - 0.03))) : prefersReducedMotion() ? 1 : 0.8
      scene.target = current
      scene.frame(dt, time)

      const still = scene.settled && (scene.open > 0.93 || !live)
      if (current !== look) setLook(current)
      if (still !== settled) setSettled(still)
      if (!ready) setReady(true)
      if (picker.current) {
        const seen = smooth(0.55, 0.9, scene.open)
        picker.current.style.opacity = seen.toFixed(3)
        picker.current.style.visibility = seen < 0.02 ? 'hidden' : 'visible'
      }
      if (still) placePins(current)
    }
  }, !flat)

  const placePins = (current: number) => {
    const scene = stage.current, list = pinLists.current[current]
    // Màn hình hẹp xếp tên món thành hàng phía trên bằng CSS.
    if (!scene || !list || window.innerWidth <= 760) return
    const [left] = scene.locate(current, 0, 0.5), [right] = scene.locate(current, 1, 0.5)
    HERO_LOOKS[current].pins.forEach((pin, i) => {
      const item = list.children[i] as HTMLElement
      const [x, y] = scene.locate(current, pin.x, pin.y)
      item.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`
      item.style.setProperty('--line', `${Math.max(30, 34 + (pin.side === 'right' ? right - x : x - left)).toFixed(0)}px`)
    })
  }

  useEffect(() => {
    const release = (event: Event) => {
      if (!picker.current?.contains(event.target as Node)) aim.current = null
    }
    window.addEventListener('wheel', release, { passive: true })
    window.addEventListener('touchstart', release, { passive: true })
    return () => {
      window.removeEventListener('wheel', release)
      window.removeEventListener('touchstart', release)
    }
  }, [])

  const goTo = (next: number) => {
    const target = clamp(next, 0, LOOKS - 1)
    if (mode !== 'live' || !stage.current || !track.current) return setLook(target)
    aim.current = { look: target, until: performance.now() + 900 }
    const { top, height } = track.current.getBoundingClientRect()
    const screen = (track.current.firstElementChild as HTMLElement).offsetHeight
    const progress = OPENING + ((target + 0.5) / LOOKS) * (1 - OPENING)
    window.scrollBy({ top: top + progress * (height - screen), behavior: 'smooth' })
  }
  const step = (by: number) => goTo((aim.current && aim.current.until > performance.now() ? aim.current.look : look) + by)

  return (
    <header ref={track} id="landing-top" className="fx-hero">
      <div className="fx-hero-screen">
        {flat
          ? <img className="fx-hero-photo" src={landingImage(HERO_LOOKS[look].id)} alt={copy.hero.looks[look].name} />
          : <>
            <canvas ref={canvas} role="img" aria-label={copy.hero.scene} className="fx-canvas" />
            <CurtainPlaceholder night={night} className={'fx-poster' + (ready ? ' is-gone' : '')} />
          </>}
        <nav aria-label={copy.nav.label} className="fx-nav">
          <a href="#landing-top" aria-label={copy.nav.home} onClick={jump('landing-top')}><Wordmark /></a>
          <div>
            {LINKS.map(([label, id]) => <a key={id} href={`#${id}`} onClick={jump(id)} className="fx-link fx-nav-link">{copy.nav[label]}</a>)}
            <button type="button" className="fx-button" onClick={onEnter}>{copy.enter}</button>
          </div>
        </nav>
        <h1 className="sr-only">{copy.title}</h1>
        {copy.hero.looks.map(({ name, items }, i) => (
          <ul key={name} ref={element => { pinLists.current[i] = element }} className="fx-pins" aria-label={name}
            aria-hidden={i !== look} data-show={(i === look && (settled || flat)) || undefined}>
            {items.map((item, n) => <li key={item} data-side={HERO_LOOKS[i].pins[n].side}><i /><b /><span>{item}</span></li>)}
          </ul>
        ))}
        <div ref={picker} role="group" aria-label={copy.hero.choose} className="fx-picker" data-waiting={(!flat && !ready) || undefined}>
          <ArrowButton direction="previous" aria-label={copy.hero.previous} onClick={() => step(-1)} />
          {copy.hero.looks.map(({ name }, i) => (
            <button key={name} type="button" className="fx-dot" aria-label={copy.hero.look(i + 1, name)} aria-current={i === look} onClick={() => goTo(i)}><span /></button>
          ))}
          <ArrowButton direction="next" aria-label={copy.hero.next} onClick={() => step(1)} />
        </div>
      </div>
    </header>
  )
}
