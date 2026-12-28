import { useState, type CSSProperties } from 'react'
import { clamp, mix } from '../motion'
import { landingImage } from '../landing-images'
import { BANDS, BAND_IMAGES, FITTING, TEMPERATURE, temperatureZone, type Band } from '../landing-data'
import type { SectionProps } from './section-props'
import { ArrowButton, StretchHeading } from './parts'

/** `direction`: món mới vào từ phải (1) hay trái (-1); 0 là lúc trang vừa mở, chưa có chuyển động. */
type Slot = { shown: number; previous: number; direction: -1 | 0 | 1; delay: number }
type Slots = Record<Band, Slot>

const slotsFor = (next: (band: Band, i: number) => Slot) =>
  Object.fromEntries(BANDS.map((band, i) => [band, next(band, i)])) as Slots

const swap = (slot: Slot, shown: number, direction: -1 | 1, delay = 0): Slot =>
  shown === slot.shown ? slot : { shown, previous: slot.shown, direction, delay }

export function WeatherSection({ copy, mode }: Pick<SectionProps, 'copy' | 'mode'>) {
  const [degrees, setDegrees] = useState(TEMPERATURE.start)
  const zone = temperatureZone(degrees)
  const [slots, setSlots] = useState<Slots>(() => slotsFor(band => {
    const shown = FITTING[band][zone][0]
    return { shown, previous: shown, direction: 0, delay: 0 }
  }))
  const text = copy.weather

  const turn = (slot: Slot, band: Band, by: number, delay = 0) => {
    const options = FITTING[band][zone]
    return swap(slot, options[(options.indexOf(slot.shown) + by + options.length) % options.length], by < 0 ? -1 : 1, delay)
  }
  const flip = (band: Band, by: -1 | 1) => setSlots(current => ({ ...current, [band]: turn(current[band], band, by) }))
  const shuffle = () => {
    const steps = BANDS.map(() => (Math.random() < 0.5 ? 1 : 2))
    setSlots(current => slotsFor((band, i) => turn(current[band], band, steps[i], i * 110)))
  }
  const changeTemperature = (next: number) => {
    setDegrees(next)
    const nextZone = temperatureZone(next)
    if (nextZone !== zone) {
      setSlots(current => slotsFor((band, i) => swap(current[band], FITTING[band][nextZone][0], nextZone > zone ? 1 : -1, i * 90)))
    }
  }

  return (
    <section id="landing-mix" className="fx-weather">
      <div className="fx-columns">
        <div className="fx-weather-text">
          <StretchHeading lines={text.title} mode={mode} />
          <p aria-hidden="true" className="fx-degrees fx-display">
            <span style={{ fontStretch: `${mix(62, 125, clamp((degrees - TEMPERATURE.min) / (TEMPERATURE.max - TEMPERATURE.min))).toFixed(1)}%` }}>{degrees}</span>
            <span>°</span>
          </p>
          <p aria-live="polite" className="fx-feel">{text.feels[zone]}</p>
          <input type="range" min={TEMPERATURE.min} max={TEMPERATURE.max} value={degrees} aria-label={text.temperature}
            aria-valuetext={`${degrees}°C`} onChange={event => changeTemperature(Number(event.target.value))} />
        </div>
        <div className="fx-mixer">
          {BANDS.map(band => (
            <div key={band} className="fx-band" data-band={band}>
              <ArrowButton direction="previous" aria-label={text.bands[band].previous} onClick={() => flip(band, -1)} />
              <BandImages band={band} slot={slots[band]} />
              <ArrowButton direction="next" aria-label={text.bands[band].next} onClick={() => flip(band, 1)} />
            </div>
          ))}
          <div className="fx-mixer-foot">
            <div aria-live="polite">{BANDS.map(band => <p key={band}>{text.bands[band].items[slots[band].shown]}</p>)}</div>
            <button type="button" className="fx-button" onClick={shuffle}>{text.shuffle}</button>
          </div>
        </div>
      </div>
    </section>
  )
}

/** Tên món đã có ngay bên dưới nên ảnh chỉ để trang trí với trình đọc màn hình. */
function BandImages({ band, slot }: { band: Band; slot: Slot }) {
  return (
    <div className="fx-band-images" style={{ '--from': slot.direction, '--delay': `${slot.delay}ms` } as CSSProperties}>
      {BAND_IMAGES[band].map(({ id, height, align }, i) => (
        <img key={id} src={landingImage(id)} alt="" loading="lazy" data-align={align} style={{ height: `${height}%` }}
          data-state={i === slot.shown ? (slot.direction ? 'in' : 'on') : i === slot.previous && slot.direction ? 'out' : undefined} />
      ))}
    </div>
  )
}
