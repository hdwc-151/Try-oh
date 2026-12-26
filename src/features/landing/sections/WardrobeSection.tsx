import { useRef, useState } from 'react'
import { clamp, mix, smooth } from '../motion'
import { useFrame } from '../frame-loop'
import { landingImage } from '../landing-images'
import { RAIL_PIECES, RAIL_START } from '../landing-data'
import { useStage } from '../use-stage'
import type { SectionProps } from './section-props'
import { ArrowButton, StretchHeading } from './parts'

const LAST = RAIL_PIECES.length - 1

export function WardrobeSection({ copy, mode, night, onFail }: SectionProps) {
  const section = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [picked, setPicked] = useState(RAIL_START)
  /** Chỉ đọc tên món khi khách tự bấm, không đọc liên tục theo cuộn trang. */
  const [announce, setAnnounce] = useState(false)
  const flat = mode === 'flat'
  const stage = useStage(canvas, {
    enabled: !flat, night, onFail,
    load: async element => {
      const { RailStage } = await import('../scenes/rail-stage')
      return () => new RailStage(element, RAIL_PIECES, RAIL_START, setPicked)
    },
  })

  useFrame((dt, time) => {
    const scene = stage.current
    if (!scene || !section.current) return
    const { top, height } = section.current.getBoundingClientRect()
    return () => {
      if (mode === 'live' && !scene.touched && !scene.dragging) {
        const progress = clamp((window.innerHeight - top) / (window.innerHeight + height))
        scene.target = Math.round(mix(1, LAST - 1, smooth(0.22, 0.82, progress)))
      }
      scene.frame(dt, time)
    }
  }, !flat)

  const step = (by: number) => {
    setAnnounce(true)
    if (stage.current) stage.current.step(by)
    else setPicked(current => clamp(current + by, 0, LAST))
  }
  const { name, kind } = copy.rail.pieces[picked]

  return (
    <section ref={section} id="landing-wardrobe" className="fx-wardrobe">
      <StretchHeading lines={copy.rail.title} mode={mode} />
      <div className="fx-rail">
        {flat
          ? <img src={landingImage(RAIL_PIECES[picked].id)} alt="" loading="lazy" />
          : <canvas ref={canvas} role="img" aria-label={copy.rail.scene} className="fx-canvas" />}
      </div>
      <div className="fx-rail-controls">
        <ArrowButton direction="previous" aria-label={copy.rail.previous} aria-disabled={picked === 0} onClick={() => step(-1)} />
        <div aria-live={announce ? 'polite' : 'off'}><p className="fx-display">{name}</p><p>{kind}</p></div>
        <ArrowButton direction="next" aria-label={copy.rail.next} aria-disabled={picked === LAST} onClick={() => step(1)} />
      </div>
    </section>
  )
}
