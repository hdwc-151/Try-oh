import { OutfitScoreDetails, scoreAxisLabel } from './OutfitScoreDetails'
import { useEffect, useId, useState } from 'react'
import { evaluateOutfit } from '../../plugins/outfit-rule-engine/engine'
import { STARTER_CLOSET_ITEMS } from './starterClosetData'

import { CITIES } from '../../../server/starter/cities'
import { mixKey, mixModes, scoreCreativeMix, type MixMode } from '../../../server/starter/creative-score'
import { compareOutfitScores, scoreCriteria } from '../../../server/starter/score-comparison'
import { occasionGroups } from '../../plugins/outfit-rule-engine/occasions'
import { nextStarterOutfit } from '../../plugins/outfit-rule-engine/nextStarterOutfit'
import type { GarmentCategory, WardrobeItem } from '../../plugins/outfit-rule-engine/types'
import { defaultMixMode, starterPieceName, wardrobeMixCopy, wardrobeScoreFormat } from '../../shared/wardrobe/mix-copy'
import { closetUiCopy } from '../../shared/wardrobe/closet-ui-copy'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { StarterPhoto } from './StarterPhoto'

const starterDragType = 'application/x-fitsy-starter-piece'
const occasionLabels = {
  en: { everyday: 'Everyday', professional: 'Work', social: 'Social events', 'everyday/leisure': 'Leisure',
    'everyday/campus': 'School', 'professional/office': 'Office', 'professional/interview': 'Interview',
    'social/dinner': 'Dinner with friends', 'social/reception': 'Formal reception' },
  'zh-Hant': { everyday: '日常', professional: '工作', social: '社交場合', 'everyday/leisure': '休閒',
    'everyday/campus': '上學', 'professional/office': '上班', 'professional/interview': '面試',
    'social/dinner': '與朋友聚餐', 'social/reception': '正式宴會' },
}

const slotDefinitions = ([
  { category: 'top', required: true },
  { category: 'bottom', required: true },
  { category: 'outerwear', required: false },
  { category: 'shoes', required: false },
  { category: 'accessory', required: false },
] as const)

export function StarterOutfitPreview({ catalog = STARTER_CLOSET_ITEMS }: { catalog?: WardrobeItem[] }) {
  const { language } = useWebLanguage()
  const copy = wardrobeMixCopy[language]
  const ui = closetUiCopy[language]
  const format = wardrobeScoreFormat(language)
  const name = (item: WardrobeItem) => starterPieceName(item, language)
  const occasionName = (id: string, fallback: string) => language === 'vi' ? fallback
    : occasionLabels[language][id as keyof typeof occasionLabels.en] ?? fallback
  const slots = slotDefinitions.map(slot => ({ ...slot, label: copy.slots[slot.category], items: catalog.filter(item => item.category === slot.category) }))
  const id = useId()
  const [selection, setSelection] = useState(() => slots.map(slot => slot.required ? (slot.items[0]?.id ?? '') : ''))
  const [previousSelection, setPreviousSelection] = useState<string[] | null>(null)
  const [locked, setLocked] = useState<Set<GarmentCategory>>(new Set())
  const [mode, setMode] = useState<MixMode>(defaultMixMode)
  const [recent, setRecent] = useState<string[]>([])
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
    }).catch(() => { if (!controller.signal.aborted) setWeatherError(ui.weatherError) })
    return () => controller.abort()
  }, [city, retry, ui.weatherError])
  const degrees = temperature.trim() ? Number(temperature) : NaN
  const hasTemperature = Number.isFinite(degrees) && degrees >= -60 && degrees <= 60
  const cityLabel = CITIES.find(c => c.id === city)?.name
  const weather = city
    ? (forecast?.city === city ? { city: cityLabel, temperatureC: forecast.temperature } : undefined)
    : (hasTemperature ? { temperatureC: degrees } : undefined)
  const [notice, setNotice] = useState('')
  const [inventorySlot, setInventorySlot] = useState<GarmentCategory>('top')
  const [hovered, setHovered] = useState<GarmentCategory | null>(null)
  const select = (index: number, value: string) => {
    setNotice('')
    setPreviousSelection(null)
    setSelection(current => current.map((id, position) => position === index ? value : id))
  }
  const outfit = catalog.filter(item => selection.includes(item.id))
  const result = evaluateOutfit(outfit, { occasion, weather })
  const previousOutfit = previousSelection ? catalog.filter(item => previousSelection.includes(item.id)) : null
  const comparison = previousOutfit && compareOutfitScores(evaluateOutfit(previousOutfit, { occasion, weather }), result)
  const creative = previousOutfit ? scoreCreativeMix(result.score, outfit, previousOutfit, mode, recent) : null
  return (
    <details lang={language} className="mx-4 mb-3 rounded-xl border border-black/10 px-4 py-2">
      <summary className="cursor-pointer text-sm font-bold">{copy.preview}</summary>
      <div className="max-h-[min(55dvh,30rem)] overflow-y-auto pb-2 pr-1">
      <label className="mt-3 block text-sm">
        {ui.occasion}
        <select className="ml-2 rounded border p-1" value={occasion} onChange={event => {
          setOccasion(event.target.value)
          setNotice('')
        }}>
          <option value="">{ui.anyOccasion}</option>
          {occasionGroups.map(group => (
            <optgroup key={group.id} label={occasionName(group.id, group.label)}>
              {group.contexts.map(context => <option key={context.id} value={context.id}>{occasionName(context.id, context.label)}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="mt-2 block text-sm">{ui.weather}
        <select className="ml-2 rounded border p-1" value={city} onChange={e => {
          setCity(e.target.value); setForecast(null); setWeatherError('')
        }}>
          <option value="">{ui.manual}</option>
          {CITIES.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {city && <p className="mt-1 text-xs" role="status">
        {weather && forecast ? <>{weather.temperatureC} °C · {new Date(forecast.asOf).toLocaleTimeString(language, { hour: '2-digit', minute: '2-digit' })} · <a href="https://open-meteo.com/" className="underline">Open-Meteo</a></>
          : weatherError ? <>{weatherError} <button type="button" onClick={() => { setWeatherError(''); setRetry(value => value + 1) }}>{ui.retry}</button></>
          : ui.weatherLoading}
      </p>}
      {!city && <label className="mt-2 block text-sm">
        {ui.degrees}
        <input type="number" min={-60} max={60} step="any" placeholder={ui.optional}
          className="ml-2 w-24 rounded border p-1" value={temperature}
          aria-invalid={Boolean(temperature) && !hasTemperature}
          aria-describedby={temperature && !hasTemperature ? id + '-temperature-error' : undefined}
          onChange={event => {
            setTemperature(event.target.value)
            setNotice('')
          }} />
      </label>}
      {!city && temperature && !hasTemperature && (
        <p id={id + '-temperature-error'} className="text-xs">{ui.invalidTemperature}</p>
      )}
      <div className="mt-3 space-y-2">
        <p className="text-xs text-ink/75">{ui.pickGroup}</p>
        <div className="flex gap-1 overflow-x-auto pb-1">
          {slots.map(slot => <button type="button" key={slot.category} aria-pressed={inventorySlot === slot.category}
            className="min-h-11 shrink-0 rounded-full border border-ink/20 px-2 text-xs aria-pressed:bg-sage-500/15"
            onClick={() => setInventorySlot(slot.category)}>{slot.label}</button>)}
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {slots.find(slot => slot.category === inventorySlot)?.items.map(item => <button type="button" key={item.id}
            draggable={!locked.has(item.category)} disabled={locked.has(item.category)} aria-pressed={selection.includes(item.id)}
            onDragStart={event => { event.dataTransfer.setData(starterDragType, item.id); event.dataTransfer.effectAllowed = 'copy' }}
            onDragEnd={() => setHovered(null)} onClick={() => select(slots.findIndex(slot => slot.category === item.category), item.id)}
            className="w-28 shrink-0 rounded-xl border border-ink/15 bg-panel p-2 text-left text-xs font-semibold aria-pressed:border-sage-600 disabled:opacity-60">
            <StarterPhoto item={item} className="mb-1 h-16 w-full rounded-lg object-contain" />
            <span className="break-words">{name(item)}</span>
          </button>)}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {slots.map((slot, index) => {
          const chosen = slot.items.find(item => item.id === selection[index])
          const held = locked.has(slot.category)
          return <div key={slot.category} data-starter-slot={slot.category}
            className={`min-w-0 rounded-xl border border-dashed p-2 ${inventorySlot === slot.category ? 'order-first' : ''} ${hovered === slot.category ? 'border-sage-600 bg-sage-500/15' : 'border-ink/25 bg-panel'}`}
            onDragOver={event => {
              if (!event.dataTransfer.types.includes(starterDragType)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = held ? 'none' : 'copy'
              if (!held) setHovered(slot.category)
            }}
            onDragLeave={event => {
              if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setHovered(null)
            }}
            onDrop={event => {
              event.preventDefault()
              setHovered(null)
              if (held) { setNotice(ui.lockedSlot); return }
              const value = event.dataTransfer.getData(starterDragType)
              if (!slot.items.some(item => item.id === value)) { setNotice(ui.wrongSlot); return }
              select(index, value)
            }}>
            <button type="button" className="mb-1 flex min-h-11 w-full items-center gap-2 text-left text-xs font-semibold"
              onClick={() => setInventorySlot(slot.category)}>
              {chosen && <StarterPhoto item={chosen} className="size-12 rounded-lg object-contain" />}
              <span className="break-words">{chosen ? name(chosen) : ui.emptySlot}</span>
            </button>
            <label htmlFor={id + slot.category} className="text-xs">
              {slot.label}
              <select id={id + slot.category} className="block w-full rounded border p-1" value={selection[index]}
                disabled={locked.has(slot.category)}
                onChange={event => select(index, event.target.value)}>
                {!slot.required && <option value="">{ui.skip}</option>}
                {slot.items.map(item => <option key={item.id} value={item.id}>{name(item)}</option>)}
              </select>
            </label>
            <label className="mt-1 flex items-center gap-1 text-xs">
              <input type="checkbox" checked={locked.has(slot.category)} disabled={!selection[index]}
                aria-label={`${language === 'vi' ? 'Giữ món' : copy.keep} · ${slot.label}`}
                onChange={event => {
                  const updated = new Set(locked)
                  if (event.target.checked) updated.add(slot.category)
                  else updated.delete(slot.category)
                  setLocked(updated)
                  setNotice('')
                  setPreviousSelection(null)
                }} />
              {language === 'vi' ? 'Giữ món' : copy.keep}
            </label>
          </div>
        })}
      </div>
      <label className="mt-3 block text-sm">
        {copy.modeLabel}
        <select className="ml-2 min-h-11 rounded border p-1" value={mode} onChange={event => {
          const value = event.target.value
          setMode(mixModes.find(candidate => candidate === value) ?? defaultMixMode)
          setPreviousSelection(null)
          setNotice('')
        }}>
          {mixModes.map(value => <option key={value} value={value}>{copy.modes[value]}</option>)}
        </select>
      </label>
      <button type="button" className="mt-3 min-h-11 rounded-full border px-3 py-1 text-sm font-bold"
        onClick={() => {
          const next = nextStarterOutfit(catalog, outfit, locked, occasion, weather, { mode, recent })
          if (next) {
            setRecent(history => [...history, mixKey(outfit)].slice(-8))
            setPreviousSelection(selection)
            setSelection(slots.map(slot => next.find(item => item.category === slot.category)?.id ?? ''))
            setNotice('')
          } else {
            setNotice(copy.noAlternative)
          }
        }}>
        {copy.suggest}
      </button>
      <p role="status" className="text-xs">{notice}</p>
      {comparison && previousSelection && previousOutfit && (
        <section aria-label={copy.comparison} className="mt-3 space-y-3 rounded-xl border border-black/10 bg-panel p-3">
          <h3 className="text-sm font-bold">{copy.comparison}</h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="min-w-0 rounded-lg bg-black/[0.04] p-2">
              <p className="font-bold">{copy.before} · {format(comparison.before)}/100</p>
              <p className="mt-1 break-words">{previousOutfit.map(name).join(' · ')}</p>
            </div>
            <div className="min-w-0 rounded-lg bg-sage-500/15 p-2">
              <p className="font-bold">{copy.after} · {format(comparison.after)}/100</p>
              <p className="mt-1 break-words">{outfit.map(name).join(' · ')}</p>
            </div>
          </div>
          {creative && <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1 text-xs tabular-nums">
            <dt>{copy.score}</dt><dd>{format(creative.score)}/100</dd>
            <dt>{copy.novelty}</dt><dd>{format(creative.novelty)}%</dd>
            {creative.repetitionPenalty > 0 && <><dt>{copy.repetition}</dt><dd>{format(creative.repetitionPenalty)}</dd></>}
          </dl>}
          {language === 'vi' && comparison.vetoReason && <p className="text-xs">{comparison.vetoReason}</p>}
          {comparison.criteria.length > 0 && <dl aria-label={language === 'vi' ? 'Chênh lệch điểm của bộ B so với A' : copy.comparison} className="space-y-1 text-xs">
            {comparison.criteria.map(({ label, change }, index) => (
              <div key={label} className="flex justify-between gap-2"><dt>{scoreAxisLabel(Object.keys(scoreCriteria)[index] as keyof typeof scoreCriteria, language)}</dt><dd className="tabular-nums">{language === 'vi' ? change : change.replace(',', '.')}</dd></div>
            ))}
          </dl>}
          <button type="button" className="rounded-full border px-3 py-1 text-sm font-bold" onClick={() => {
            setSelection(previousSelection)
            setPreviousSelection(null)
            setNotice(copy.restored)
          }}>{copy.restore}</button>
        </section>
      )}
      <ul aria-label="Màu của bộ đang phối" className="mt-3 flex flex-wrap gap-2">
        {outfit.map(item => (
          <li key={item.id} className="inline-flex items-center gap-1.5 text-xs">
            <span aria-hidden="true" className="size-4 rounded-full border border-black/15" style={{ backgroundColor: item.dominantHex }} />
            {name(item)}
          </li>
        ))}
      </ul>
      <p aria-live="polite" className="mt-3 text-sm">
        <strong>{language === 'vi' ? 'Điểm phối tham khảo' : copy.harmony} · {format(result.score)}/100</strong>
        {language === 'vi' && <><br />{result.vetoReason || result.reason}</>}
      </p>
      <OutfitScoreDetails result={result} temperatureC={weather?.temperatureC} city={cityLabel} language={language} />
      </div>
    </details>
  )
}
