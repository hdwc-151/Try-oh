import { useId } from 'react'
import { catalogLabel, garmentCatalogCopy, garmentTagGroups, garmentTagLimit, garmentTypes, type CatalogCategory, type GarmentTagId, type GarmentTypeId } from '../../shared/wardrobe/garment-catalog'
import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'

export function GarmentCatalogFields({ category, itemType, tags, language, onType, onTags }: {
  category: CatalogCategory
  itemType: GarmentTypeId | null
  tags: GarmentTagId[]
  language: WardrobeLanguage
  onType: (type: GarmentTypeId | null) => void
  onTags: (tags: GarmentTagId[]) => void
}) {
  const id = useId()
  const copy = garmentCatalogCopy[language]
  return <div className="space-y-2" lang={language}>
    <label className="block text-xs font-semibold" htmlFor={id}>{copy.type}</label>
    <select id={id} value={itemType ?? ''} className="min-h-11 w-full rounded-xl border border-ink/15 bg-panel px-3 text-sm text-ink"
      onChange={event => onType(garmentTypes[category].find(choice => choice.id === event.currentTarget.value)?.id ?? null)}>
      <option value="">{copy.general}</option>
      {garmentTypes[category].map(choice => <option value={choice.id} key={choice.id}>{catalogLabel(choice, language)}</option>)}
    </select>
    <details className="rounded-xl border border-ink/15 px-3">
      <summary className="cursor-pointer py-3 text-sm font-semibold">{copy.tags}{tags.length > 0 && ` (${tags.length})`}</summary>
      <p className="mb-1 text-xs text-ink/75">{copy.tagLimit}</p>
      {(Object.keys(garmentTagGroups) as Array<keyof typeof garmentTagGroups>).map(group =>
        <fieldset key={group} className="mb-3 flex flex-wrap gap-1.5">
          <legend className="py-1 text-xs font-semibold">{copy[group]}</legend>
          {garmentTagGroups[group].map(choice => {
            const active = tags.includes(choice.id)
            return <button key={choice.id} type="button" aria-pressed={active}
              disabled={!active && tags.length >= garmentTagLimit}
              onClick={() => onTags(active ? tags.filter(tag => tag !== choice.id) : [...tags, choice.id])}
              className={`min-h-11 rounded-full border px-3 text-xs font-medium disabled:opacity-40 ${active ? 'border-sage-700 bg-sage-800 text-white' : 'border-ink/15 text-ink'}`}>
              {catalogLabel(choice, language)}
            </button>
          })}
        </fieldset>
      )}
    </details>
  </div>
}
