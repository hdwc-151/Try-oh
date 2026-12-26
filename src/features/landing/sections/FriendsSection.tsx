import { useRef, useState } from 'react'
import { clamp, ease, smooth } from '../motion'
import { useFrame } from '../frame-loop'
import { landingImage } from '../landing-images'
import { useStage } from '../use-stage'
import { loadPrintFont } from '../print-font'
import type { SectionProps } from './section-props'
import { StretchHeading } from './parts'

const PHOTOS = ['vote-a', 'vote-b']

/** Phần hỏi bạn bè đứng yên trong lúc tấm rèm khép lại phủ lên nó. */
export function FriendsSection({ copy, mode, night, onFail, onEnter }: SectionProps & { onEnter: () => void }) {
  const track = useRef<HTMLElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const under = useRef<HTMLDivElement>(null)
  const cloth = useRef<HTMLDivElement>(null)
  const over = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [vote, setVote] = useState<number | null>(null)
  const flat = mode === 'flat'
  const stage = useStage(canvas, {
    enabled: !flat, night, onFail,
    load: async element => {
      const [{ CurtainStage }] = await Promise.all([import('../scenes/curtain-stage'), loadPrintFont(copy.closing.print)])
      return () => {
        const curtain = new CurtainStage(element, { print: copy.closing.print, printWidth: 0.84, hem: -1.1, overlay: true })
        curtain.open = curtain.away = mode === 'live' ? 1 : 0
        return curtain
      }
    },
  })

  useFrame((dt, time) => {
    if (!track.current || !screen.current || !under.current || !cloth.current || !over.current) return
    const live = mode === 'live'
    const height = screen.current.offsetHeight
    // Cao hơn màn hình (điện thoại) thì đứng yên khi mép dưới chạm đáy, để đọc hết nội dung rồi rèm mới khép.
    const top = live ? Math.min(0, window.innerHeight - height) : 0
    const box = track.current.getBoundingClientRect()
    const closing = live ? clamp((top - box.top) / Math.max(1, box.height - height)) : 1
    const open = live ? 1 - ease(clamp((closing - 0.06) / 0.62)) : 0
    const parts = { screen: screen.current, under: under.current, cloth: cloth.current, over: over.current }
    return () => {
      parts.screen.style.top = `${top}px`
      const scene = stage.current
      const visible = scene ? 1 - smooth(0.08, 0.4, open) : 0
      const shut = open < 0.3
      parts.over.style.opacity = visible.toFixed(3)
      parts.over.inert = visible < 0.1
      parts.under.inert = live && shut
      parts.cloth.style.pointerEvents = shut ? 'auto' : 'none'
      if (!scene) return
      scene.open = open
      scene.away = live ? 1 - smooth(0, 0.2, closing) : 0
      scene.frame(dt, time)
    }
  }, !flat)

  return (
    <section ref={track} id="landing-friends" className="fx-friends">
      <div ref={screen} className="fx-friends-screen">
        <div ref={under} className="fx-friends-under">
          <div className="fx-columns">
            <div className="fx-friends-text">
              <StretchHeading lines={copy.friends.title} mode={mode} />
              <ul>{copy.friends.points.map(point => <li key={point}>{point}</li>)}</ul>
            </div>
            <div className="fx-tags">
              {copy.friends.outfits.map(({ name, photo }, i) => (
                <button key={name} type="button" aria-pressed={vote === i} className="fx-tag" onClick={() => setVote(i)}>
                  <i aria-hidden="true" /><b aria-hidden="true" />
                  <img src={landingImage(PHOTOS[i])} alt={photo} loading="lazy" />
                  <span className="fx-display">{name}</span>
                  <span aria-hidden="true" className="fx-stamp fx-display">{copy.friends.picked}</span>
                </button>
              ))}
              <p className="fx-tags-hint">{copy.friends.hint}</p>
            </div>
          </div>
        </div>
        <div ref={cloth} className="fx-cloth">
          {flat
            ? <p aria-hidden="true" className="fx-cloth-print fx-display">{copy.closing.print}</p>
            : <canvas ref={canvas} role="img" aria-label={copy.closing.scene} className="fx-canvas" />}
          <div ref={over} className="fx-closing">
            <h2 className="fx-display">{copy.closing.title}</h2>
            <button type="button" className="fx-button" onClick={onEnter}>{copy.enter}</button>
          </div>
        </div>
      </div>
      <div aria-hidden="true" className="fx-friends-run" />
    </section>
  )
}
