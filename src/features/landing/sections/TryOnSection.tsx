import { useRef, useState } from 'react'
import { prefersReducedMotion, trackProgress } from '../motion'
import { useFrame } from '../frame-loop'
import { landingImage } from '../landing-images'
import { TRY_ON_LOOKS } from '../landing-data'
import { useStage } from '../use-stage'
import type { SectionProps } from './section-props'
import { StretchHeading } from './parts'

const stepAt = (progress: number) => (progress < 0.3 ? 0 : progress < 0.8 ? 1 : 2)

export function TryOnSection({ copy, mode, night, onFail, onPick }: SectionProps & { onPick: (pendingLook: number) => void }) {
  const track = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [look, setLook] = useState(0)
  const [step, setStep] = useState(0)
  const flat = mode === 'flat'
  const stage = useStage(canvas, {
    enabled: !flat, night, onFail,
    load: async element => {
      const { TryOnStage } = await import('../scenes/try-on-stage')
      return () => new TryOnStage(element, progress => setStep(stepAt(progress)))
    },
  })

  useFrame((dt, time) => {
    const scene = stage.current
    if (!scene || !track.current) return
    const progress = mode === 'live' ? trackProgress(track.current) : prefersReducedMotion() ? 1 : 0.3
    return () => {
      scene.scroll = progress
      scene.frame(dt, time)
    }
  }, !flat)

  const pick = (index: number) => {
    setLook(index)
    stage.current?.pick(index)
    onPick(TRY_ON_LOOKS[index].pendingLook)
  }

  return (
    <section ref={track} id="landing-try-on" className="fx-try">
      <div className="fx-try-screen">
        {flat
          ? <img className="fx-try-photo" src={landingImage(TRY_ON_LOOKS[look].image)} alt={copy.tryOn.looks[look]} loading="lazy" />
          : <canvas ref={canvas} role="img" aria-label={copy.tryOn.scene} className="fx-canvas" />}
        <div className="fx-try-text">
          <StretchHeading lines={copy.tryOn.title} mode={mode} />
          <ol className="fx-steps">
            {copy.tryOn.steps.map(({ title, detail }, i) => (
              <li key={title} data-on={i === step || flat || undefined}><i aria-hidden="true" /><p className="fx-display">{title}</p><p>{detail}</p></li>
            ))}
          </ol>
          <div role="group" aria-label={copy.tryOn.choose} className="fx-looks">
            {copy.tryOn.looks.map((name, i) => (
              <button key={name} type="button" aria-pressed={i === look} onClick={() => pick(i)}>{name}</button>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
