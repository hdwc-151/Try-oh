import { OutfitScoreDetails } from './OutfitScoreDetails'
import { useEffect, useId, useState } from 'react'
import { evaluateOutfit } from '../../plugins/outfit-rule-engine/engine'
import { STARTER_CLOSET_ITEMS } from './starterClosetData'

import { CITIES } from '../../../server/starter/cities'
import { compareOutfitScores } from '../../../server/starter/score-comparison'
import { occasionGroups } from '../../plugins/outfit-rule-engine/occasions'
import { nextStarterOutfit } from '../../plugins/outfit-rule-engine/nextStarterOutfit'
import type { GarmentCategory, WardrobeItem } from '../../plugins/outfit-rule-engine/types'

const slotDefinitions = ([
  { category: 'top', label: 'Áo', required: true },
  { category: 'bottom', label: 'Quần hoặc váy', required: true },
  { category: 'outerwear', label: 'Áo khoác', required: false },
  { category: 'shoes', label: 'Giày', required: false },
  { category: 'accessory', label: 'Phụ kiện', required: false },
] as const)

export function StarterOutfitPreview({ catalog = STARTER_CLOSET_ITEMS }: { catalog?: WardrobeItem[] }) {
  const slots = slotDefinitions.map(slot => ({ ...slot, items: catalog.filter(item => item.category === slot.category) }))
  const id = useId()
  const [selection, setSelection] = useState(() => slots.map(slot => slot.required ? slot.items[0].id : ''))
  const [previousSelection, setPreviousSelection] = useState<string[] | null>(null)
  const [locked, setLocked] = useState<Set<GarmentCategory>>(new Set())
  const [occasion, setOccasion] = useState('')
  const [temperature, setTemperature] = useState('')
  const [city, setCity] = useState('')
  const [forecast, setForecast] = useState<{ city: string; temperature: number; asOf: string } | null>(null)
  const [weatherError, setWeatherError] = useState('')
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!city) return
    const controller = new AbortController()
    fetch('/api/weather/' + city, { signal: controller.signal }).then(async res => {
      if (!res.ok) throw new Error()
      const data = await res.json()
      if (!controller.signal.aborted) setForecast({ city, temperature: data.temperature, asOf: data.asOf })
    }).catch(() => { if (!controller.signal.aborted) setWeatherError('Chưa tải được dự báo.') })
    return () => controller.abort()
  }, [city, retry])
  const degrees = temperature.trim() ? Number(temperature) : NaN
  const hasTemperature = Number.isFinite(degrees) && degrees >= -60 && degrees <= 60
  const cityLabel = CITIES.find(c => c.id === city)?.name
  const weather = city
    ? (forecast?.city === city ? { city: cityLabel, temperatureC: forecast.temperature } : undefined)
    : (hasTemperature ? { temperatureC: degrees } : undefined)
  const [notice, setNotice] = useState('')
  const outfit = catalog.filter(item => selection.includes(item.id))
  const result = evaluateOutfit(outfit, { occasion, weather })
  const previousOutfit = previousSelection ? catalog.filter(item => previousSelection.includes(item.id)) : null
  const comparison = previousOutfit && compareOutfitScores(evaluateOutfit(previousOutfit, { occasion, weather }), result)
  return (
    <details className="mx-4 mb-3 rounded-xl border border-black/10 px-4 py-2">
      <summary className="cursor-pointer text-sm font-bold">Thử phối đồ mẫu</summary>
      <div className="max-h-[min(55dvh,30rem)] overflow-y-auto pb-2 pr-1">
      <label className="mt-3 block text-sm">
        Nhu cầu mặc
        <select className="ml-2 rounded border p-1" value={occasion} onChange={event => {
          setOccasion(event.target.value)
          setNotice('')
        }}>
          <option value="">Phối tự do</option>
          {occasionGroups.map(group => (
            <optgroup key={group.id} label={group.label}>
              {group.contexts.map(context => <option key={context.id} value={context.id}>{context.label}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="mt-2 block text-sm">Thời tiết nơi mặc
        <select className="ml-2 rounded border p-1" value={city} onChange={e => {
          setCity(e.target.value); setForecast(null); setWeatherError('')
        }}>
          <option value="">Tự nhập</option>
          {CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {city && <p className="mt-1 text-xs" role="status">
        {weather && forecast ? <>{weather.temperatureC} °C · {new Date(forecast.asOf).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })} · <a href="https://open-meteo.com/" className="underline">Open-Meteo</a></>
          : weatherError ? <>{weatherError} <button type="button" onClick={() => { setWeatherError(''); setRetry(value => value + 1) }}>Thử lại</button></>
          : 'Đang tải dự báo…'}
      </p>}
      {!city && <label className="mt-2 block text-sm">
        Nhiệt độ nơi bạn mặc (°C)
        <input type="number" min={-60} max={60} step="any" placeholder="Tùy chọn"
          className="ml-2 w-24 rounded border p-1" value={temperature}
          aria-invalid={Boolean(temperature) && !hasTemperature}
          aria-describedby={temperature && !hasTemperature ? id + '-temperature-error' : undefined}
          onChange={event => {
            setTemperature(event.target.value)
            setNotice('')
          }} />
      </label>}
      {!city && temperature && !hasTemperature && (
        <p id={id + '-temperature-error'} className="text-xs">Nhập nhiệt độ từ −60 đến 60 °C. Điểm hiện dùng mức mặc định.</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-2">
        {slots.map((slot, index) => (
          <div key={slot.category}>
            <label htmlFor={id + slot.category} className="text-xs">
              {slot.label}
              <select id={id + slot.category} className="block w-full rounded border p-1" value={selection[index]}
                disabled={locked.has(slot.category)}
                onChange={event => {
                  setNotice('')
                  setPreviousSelection(null)
                  setSelection(selection.map((value, i) => i === index ? event.target.value : value))
                }}>
                {!slot.required && <option value="">Bỏ qua</option>}
                {slot.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <label className="mt-1 flex items-center gap-1 text-xs">
              <input type="checkbox" checked={locked.has(slot.category)} disabled={!selection[index]}
                aria-label={`Giữ món · ${slot.label}`}
                onChange={event => {
                  const updated = new Set(locked)
                  if (event.target.checked) updated.add(slot.category)
                  else updated.delete(slot.category)
                  setLocked(updated)
                  setNotice('')
                  setPreviousSelection(null)
                }} />
              Giữ món
            </label>
          </div>
        ))}
      </div>
      <button type="button" className="mt-3 rounded-full border px-3 py-1 text-sm font-bold"
        onClick={() => {
          const next = nextStarterOutfit(catalog, outfit, locked, occasion, weather)
          if (next) {
            setPreviousSelection(selection)
            setSelection(slots.map(slot => next.find(item => item.category === slot.category)?.id ?? ''))
            setNotice('')
          } else {
            setNotice('Chưa có cách phối khác. Hãy bỏ giữ món hoặc chọn thêm món.')
          }
        }}>
        Gợi ý bộ khác
      </button>
      <p role="status" className="text-xs">{notice}</p>
      {comparison && previousSelection && previousOutfit && (
        <section aria-label="So sánh hai bộ phối" className="mt-3 space-y-3 rounded-xl border border-black/10 bg-panel p-3">
          <h3 className="text-sm font-bold">So sánh hai bộ phối</h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="min-w-0 rounded-lg bg-black/[0.04] p-2">
              <p className="font-bold">Bộ A · {comparison.before}/100</p>
              <p className="mt-1 break-words">{previousOutfit.map(item => item.name).join(' · ')}</p>
            </div>
            <div className="min-w-0 rounded-lg bg-sage-100 p-2">
              <p className="font-bold">Bộ B · {comparison.after}/100</p>
              <p className="mt-1 break-words">{outfit.map(item => item.name).join(' · ')}</p>
            </div>
          </div>
          {comparison.vetoReason && <p className="text-xs">{comparison.vetoReason}</p>}
          {comparison.criteria.length > 0 && <dl aria-label="Chênh lệch điểm của bộ B so với A" className="space-y-1 text-xs">
            {comparison.criteria.map(({ label, change }) => (
              <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd className="tabular-nums">{change}</dd></div>
            ))}
          </dl>}
          <button type="button" className="rounded-full border px-3 py-1 text-sm font-bold" onClick={() => {
            setSelection(previousSelection)
            setPreviousSelection(null)
            setNotice('Đã chọn lại bộ A.')
          }}>Dùng lại bộ A</button>
        </section>
      )}
      <ul aria-label="Màu của bộ đang phối" className="mt-3 flex flex-wrap gap-2">
        {outfit.map(item => (
          <li key={item.id} className="inline-flex items-center gap-1.5 text-xs">
            <span aria-hidden="true" className="size-4 rounded-full border border-black/15" style={{ backgroundColor: item.dominantHex }} />
            {item.name}
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-3 text-sm">
        <strong>Điểm phối tham khảo · {result.formattedScore}/100</strong>
        <br />{result.vetoReason || result.reason}
      </p>
      <OutfitScoreDetails result={result} temperatureC={weather?.temperatureC} city={cityLabel} />
      </div>
    </details>
  )
}
