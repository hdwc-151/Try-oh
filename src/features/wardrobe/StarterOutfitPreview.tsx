import { useId, useState } from 'react'
import { evaluateOutfit } from '../../plugins/outfit-rule-engine/engine'
import { STARTER_CLOSET_ITEMS } from './starterClosetData'

const slots = [
  { category: 'top', label: 'Áo', required: true },
  { category: 'bottom', label: 'Quần hoặc váy', required: true },
  { category: 'outerwear', label: 'Áo khoác', required: false },
  { category: 'shoes', label: 'Giày', required: false },
  { category: 'accessory', label: 'Phụ kiện', required: false },
].map(slot => ({ ...slot, items: STARTER_CLOSET_ITEMS.filter(item => item.category === slot.category) }))

export function StarterOutfitPreview() {
  const id = useId()
  const [selection, setSelection] = useState(() => slots.map(slot => slot.required ? slot.items[0].id : ''))
  const outfit = STARTER_CLOSET_ITEMS.filter(item => selection.includes(item.id))
  const result = evaluateOutfit(outfit)
  return (
    <details className="mx-4 mb-3 rounded-xl border border-black/10 px-4 py-2">
      <summary className="cursor-pointer text-sm font-bold">Thử phối đồ mẫu</summary>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {slots.map((slot, index) => (
          <label key={slot.category} htmlFor={id + slot.category} className="text-xs">
            {slot.label}
            <select id={id + slot.category} className="block w-full rounded border p-1" value={selection[index]}
              onChange={event => setSelection(selection.map((value, i) => i === index ? event.target.value : value))}>
              {!slot.required && <option value="">Bỏ qua</option>}
              {slot.items.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        ))}
      </div>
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
    </details>
  )
}
