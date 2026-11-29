import { OutfitScoreDetails } from './OutfitScoreDetails'
import { useId, useState } from 'react'
import { evaluateOutfit } from '../../plugins/outfit-rule-engine/engine'
import { STARTER_CLOSET_ITEMS } from './starterClosetData'

import { occasionGroups } from '../../plugins/outfit-rule-engine/occasions'
import { nextStarterOutfit } from '../../plugins/outfit-rule-engine/nextStarterOutfit'
import type { GarmentCategory } from '../../plugins/outfit-rule-engine/types'

const slots = ([
  { category: 'top', label: 'Áo', required: true },
  { category: 'bottom', label: 'Quần hoặc váy', required: true },
  { category: 'outerwear', label: 'Áo khoác', required: false },
  { category: 'shoes', label: 'Giày', required: false },
  { category: 'accessory', label: 'Phụ kiện', required: false },
] as const).map(slot => ({ ...slot, items: STARTER_CLOSET_ITEMS.filter(item => item.category === slot.category) }))

export function StarterOutfitPreview() {
  const id = useId()
  const [selection, setSelection] = useState(() => slots.map(slot => slot.required ? slot.items[0].id : ''))
  const [locked, setLocked] = useState<Set<GarmentCategory>>(new Set())
  const [occasion, setOccasion] = useState('')
  const [temperature, setTemperature] = useState('')
  const degrees = temperature.trim() ? Number(temperature) : NaN
  const hasTemperature = Number.isFinite(degrees) && degrees >= -60 && degrees <= 60
  const weather = hasTemperature ? { temperatureC: degrees } : undefined
  const [notice, setNotice] = useState('')
  const outfit = STARTER_CLOSET_ITEMS.filter(item => selection.includes(item.id))
  const result = evaluateOutfit(outfit, { occasion, weather })
  return (
    <details className="mx-4 mb-3 rounded-xl border border-black/10 px-4 py-2">
      <summary className="cursor-pointer text-sm font-bold">Thử phối đồ mẫu</summary>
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
      <label className="mt-2 block text-sm">
        Nhiệt độ nơi bạn mặc (°C)
        <input type="number" min={-60} max={60} step="any" placeholder="Tùy chọn"
          className="ml-2 w-24 rounded border p-1" value={temperature}
          aria-invalid={Boolean(temperature) && !hasTemperature}
          aria-describedby={temperature && !hasTemperature ? id + '-temperature-error' : undefined}
          onChange={event => {
            setTemperature(event.target.value)
            setNotice('')
          }} />
      </label>
      {temperature && !hasTemperature && (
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
                }} />
              Giữ món
            </label>
          </div>
        ))}
      </div>
      <button type="button" className="mt-3 rounded-full border px-3 py-1 text-sm font-bold"
        onClick={() => {
          const next = nextStarterOutfit(STARTER_CLOSET_ITEMS, outfit, locked, occasion, weather)
          if (next) {
            setSelection(slots.map(slot => next.find(item => item.category === slot.category)?.id ?? ''))
            setNotice('')
          } else {
            setNotice('Chưa có cách phối khác. Hãy bỏ giữ món hoặc chọn thêm món.')
          }
        }}>
        Gợi ý bộ khác
      </button>
      <p role="status" className="text-xs">{notice}</p>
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
      <OutfitScoreDetails result={result} temperatureC={weather?.temperatureC} />
    </details>
  )
}
