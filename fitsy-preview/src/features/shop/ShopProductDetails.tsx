import { shopCollections, shopDetailTextLimits, type ShopDetailField, type ShopProductDetails } from '../../../server/shop/types'
import { useId, useState } from 'react'
import type { Garment, GarmentCategory } from '../../types/fitting-room'
import { appViewPaths } from '../../navigation'
import { garmentApi } from '../../services/garment-api'
import { thumbnailUrl } from '../../services/image-url'
import type { ShopProduct } from '../../services/shop-api'
import { policyCopy, policyPath } from '../../shared/account/policy-catalog'
import { extractPhotoCopy } from '../../shared/wardrobe/intake-copy'
import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'
import { shopDetailsCopy } from './shop-details-copy'

const fields = Object.keys(shopDetailTextLimits) as ShopDetailField[]
const inputClass = 'min-h-11 w-full min-w-0 rounded-xl border border-ink/20 bg-panel px-3 text-sm font-normal text-ink'

export function ShopDetailsFields({ value, onChange, language }: {
  value: ShopProductDetails; onChange: (value: ShopProductDetails) => void; language: WardrobeLanguage
}) {
  const copy = shopDetailsCopy[language]
  const id = useId()
  const categories = extractPhotoCopy[language].categories
  const update = (next: Partial<ShopProductDetails>) => onChange({ ...value, ...next })
  return (
    <details className="space-y-3 rounded-xl border border-ink/15 bg-canvas px-3 sm:col-span-2 lg:col-span-full">
      <summary className="cursor-pointer py-3 text-sm font-semibold text-ink">{copy.sellerDetails}</summary>
      <div className="grid gap-3 pb-3 sm:grid-cols-2">
        <div className="grid gap-1 text-sm font-medium">
          <label htmlFor={id + '-collection'}>{copy.collection}</label>
          <select id={id + '-collection'} value={value.collection ?? ''} onChange={event => update({ collection: shopCollections.find(item => item === event.target.value) })}
            className={inputClass}>
            <option value="">{copy.noCollection}</option>
            {shopCollections.map(item => <option key={item} value={item}>{copy.collections[item]}</option>)}
          </select>
        </div>
        <div className="grid gap-1 text-sm font-medium">
          <label htmlFor={id + '-category'}>{copy.category}</label>
          <select id={id + '-category'} value={value.garmentCategory ?? ''} onChange={event => {
            const category = Object.keys(categories).find(key => key === event.target.value) as GarmentCategory | undefined
            update({ garmentCategory: category })
          }} className={inputClass}>
            <option value="">{copy.noCategory}</option>
            {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        {value.collection === 'local-workshop' && <p className="text-xs leading-relaxed text-ink/75 sm:col-span-2">{copy.requiredLocal}</p>}
        {fields.map(field => <label key={field} className="grid gap-1 text-sm font-medium">
          {copy.fields[field]}
          <input value={value[field] ?? ''} className={inputClass} maxLength={shopDetailTextLimits[field]}
            onChange={event => update({ [field]: event.target.value })} />
        </label>)}
      </div>
    </details>
  )
}

const stylingCategories: Record<GarmentCategory, readonly GarmentCategory[]> = {
  tops: ['bottoms', 'shoes'],
  bottoms: ['tops', 'shoes'],
  outerwear: ['tops', 'bottoms', 'onepiece'],
  onepiece: ['outerwear', 'shoes', 'accessories'],
  shoes: ['bottoms', 'onepiece'],
  accessories: ['tops', 'onepiece', 'outerwear'],
}

function wardrobeIdeas(category: GarmentCategory, garments: readonly Garment[]) {
  return stylingCategories[category].flatMap(slot => {
    const garment = garments.find(item => item.category === slot)
    return garment ? [garment] : []
  }).slice(0, 2)
}

export function BuyerDetails({ product, language }: { product: ShopProduct; language: WardrobeLanguage }) {
  const copy = shopDetailsCopy[language]
  const details = product.details
  return (
    <div className="space-y-3 border-t border-ink/10 px-3 py-3 text-sm leading-relaxed">
      {details && fields.some(field => details[field]) && <>
        <p className="text-xs text-ink/70">{copy.provided}</p>
        <dl className="space-y-1.5">
          {fields.map(field => details[field] && <div key={field}>
            <dt className="text-xs font-semibold text-ink/75">{copy.fields[field]}</dt>
            <dd className="break-words">{details[field]}</dd>
          </div>)}
        </dl>
      </>}
      {details?.garmentCategory && <WardrobeIdeas category={details.garmentCategory} language={language} />}
      <p className="text-ink/80">{copy.finalTerms}</p>
      <a href={policyPath + '?muc=shopping'} className="inline-flex min-h-11 items-center font-medium underline">{policyCopy[language].readMore}</a>
    </div>
  )
}

function WardrobeIdeas({ category, language }: { category: GarmentCategory; language: WardrobeLanguage }) {
  const copy = shopDetailsCopy[language]
  const [garments, setGarments] = useState<Garment[] | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle')
  const ideas = garments ? wardrobeIdeas(category, garments) : []

  async function loadWardrobe() {
    setStatus('loading')
    try {
      setGarments(await garmentApi.list())
      setStatus('idle')
    } catch {
      setStatus('error')
    }
  }

  if (!garments) return <div>
    <button type="button" onClick={() => void loadWardrobe()} disabled={status === 'loading'}
      className="min-h-11 text-left font-medium underline disabled:opacity-60">
      {status === 'loading' ? copy.wardrobeLoading : copy.wardrobe}
    </button>
    {status === 'error' && <p role="alert">{copy.wardrobeError}</p>}
  </div>

  return <section className="space-y-2">
    <h3 className="text-xs font-semibold">{copy.wardrobe}</h3>
    {ideas.length > 0 ? <ul className="space-y-2">
      {ideas.map(item => <li key={item.id} className="flex items-center gap-2">
        <img src={thumbnailUrl(item.frontProcessedUrl || item.frontOriginalUrl, 160)} alt="" loading="lazy"
          className="size-10 rounded-md bg-canvas object-contain" />
        <span className="break-words text-xs">{item.name || extractPhotoCopy[language].categories[item.category]}</span>
      </li>)}
    </ul> : <p role="status" className="text-xs text-ink/75">{copy.wardrobeEmpty}</p>}
    <a href={appViewPaths.wardrobe} className="inline-flex min-h-11 items-center font-medium underline">{copy.openWardrobe}</a>
  </section>
}
