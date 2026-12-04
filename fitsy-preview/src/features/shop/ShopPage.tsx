import { Eye, EyeOff, FileSpreadsheet, ImageOff, Link2, Loader2, MousePointerClick, Pencil, Plus, ShoppingBag, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { rankClosetMatches } from '../../../server/closet-search/match'
import { shopCollections, type ShopCollection, type ShopProductDetails } from '../../../server/shop/types'
import { partnerPath, policyCopy } from '../../shared/account/policy-catalog'
import { SearchField } from '../../shared/components/SearchField'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import type { WardrobeLanguage } from '../../shared/wardrobe/ui-language'
import { formatVnd, shopApi, type ManagedShopProduct, type ShopImportResult, type ShopProduct } from '../../services/shop-api'
import type { AuthUser } from '../../types/auth'
import { BuyerDetails, ShopDetailsFields } from './ShopProductDetails'
import { shopDetailsCopy } from './shop-details-copy'
import { shopManagerCopy } from './shop-manager-copy'

const emptyForm = { affiliateUrl: '', title: '', priceVnd: '', imageUrl: '', subId: '' }
const collectionButton = 'min-h-11 rounded-full border border-ink/20 px-3 text-sm font-medium aria-pressed:border-sage-700 aria-pressed:bg-sage-500/15'

function productTerms({ details }: ShopProduct) {
  if (!details) return []
  const { maker, origin, material, collection } = details
  const collectionTerms = collection ? Object.values(shopDetailsCopy).map(copy => copy.collections[collection]) : []
  return [maker ?? '', origin ?? '', material ?? '', ...collectionTerms]
}

export function ShopPage({ user }: { user: AuthUser }) {
  const { language } = useWebLanguage()
  const copy = shopDetailsCopy[language]
  const isManager = user.role === 'admin' || user.role === 'koc'
  const [products, setProducts] = useState<ShopProduct[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [selectedCollection, setSelectedCollection] = useState<ShopCollection | null>(null)

  const reload = useCallback(async () => {
    try {
      setProducts(await shopApi.list())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [])

  useEffect(() => { void reload() }, [reload])

  const collections = shopCollections.filter(collection => products?.some(product => product.details?.collection === collection))
  const activeCollection = selectedCollection && collections.includes(selectedCollection) ? selectedCollection : null
  const matches = rankClosetMatches(
    (products ?? []).filter(product => !activeCollection || product.details?.collection === activeCollection),
    query, product => product.title, productTerms,
  )
  return (
    <main lang={language} className="mx-auto w-full max-w-[1120px] px-3 py-5 sm:px-6 sm:py-8">
      <header className="mb-6">
        <h1 className="font-display text-2xl font-bold sm:text-3xl">{copy.title}</h1>
        <p className="mt-1 text-sm text-ink/75">{copy.browse}</p>
      </header>

      {isManager && <ShopManager language={language} onChanged={() => void reload()} />}
      {Boolean(products?.length) && (
        <div className="mb-5 max-w-2xl space-y-2">
          <SearchField label={copy.search} placeholder={copy.search} clearLabel={copy.clear} value={query} onChange={setQuery} />
          {collections.length > 0 && <div role="group" aria-label={copy.collection} className="flex flex-wrap gap-2">
            <button type="button" aria-pressed={!activeCollection} className={collectionButton} onClick={() => setSelectedCollection(null)}>{copy.all}</button>
            {collections.map(collection => <button key={collection} type="button" className={collectionButton}
              aria-pressed={activeCollection === collection} onClick={() => setSelectedCollection(collection)}>{copy.collections[collection]}</button>)}
          </div>}
          {(query.trim() || activeCollection) && <p role="status" className="text-xs text-ink/75">{copy.found(matches.length)}</p>}
        </div>
      )}

      {failed && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">{copy.loadError}</p>}

      {!products ? (
        !failed && <div className="grid min-h-64 place-items-center text-ink/40"><Loader2 aria-hidden="true" className="animate-spin" /></div>
      ) : products.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-black/10 bg-white/60 p-10 text-center text-sm text-ink/45">
          <ShoppingBag className="mx-auto mb-3 text-ink/25" />
          {copy.empty}
        </div>
      ) : matches.length === 0 ? (
        <p className="rounded-3xl border border-dashed border-ink/15 p-6 text-center text-sm">{copy.noResults}</p>
      ) : (
        <section className="grid items-start gap-3 min-[410px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
          {matches.map(product => <ProductCard key={product.id} product={product} language={language} />)}
        </section>
      )}
    </main>
  )
}

function ProductImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return <div className="grid aspect-square w-full place-items-center bg-sand-100 text-ink/25"><ImageOff size={28} /></div>
  }
  return <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="aspect-square w-full object-cover" />
}

function ProductCard({ product, language }: { product: ShopProduct; language: WardrobeLanguage }) {
  const [expanded, setExpanded] = useState(false)
  const copy = shopDetailsCopy[language]
  const price = formatVnd(product.priceVnd, language)
  const group = product.details?.collection
  return (
    <article className="min-w-0 overflow-hidden rounded-[22px] border border-ink/15 bg-panel">
      <ProductImage key={product.imageUrl ?? ''} src={product.imageUrl} alt={product.title} />
      <div className="space-y-2 p-3">
        <h2 className="break-words text-sm font-semibold leading-snug">{product.title}</h2>
        {group && <p className="text-xs font-medium text-ink/75">{copy.collections[group]}</p>}
        <p className="text-xs text-ink/80">{price ? <>{copy.price} <strong>{price}</strong></> : copy.priceAtSeller}</p>
      </div>
      <details onToggle={event => setExpanded(event.currentTarget.open)} className="border-y border-ink/10">
        <summary className="cursor-pointer px-3 py-3 text-sm font-medium">{copy.buyerDetails}</summary>
        {expanded && <BuyerDetails product={product} language={language} />}
      </details>
      <div className="p-3">
          <a
            href={product.buyUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full bg-[#b5361c] px-2 py-2 text-center text-xs font-bold text-white transition hover:bg-[#982a17]"
          >
            <ShoppingBag size={14} aria-hidden="true" className="shrink-0" /> {copy.visit}
          </a>
          <p className="mt-1.5 text-center text-xs text-ink/75">{copy.affiliate}</p>
      </div>
    </article>
  )
}

function ShopManager({ onChanged, language }: { onChanged: () => void; language: WardrobeLanguage }) {
  const copy = shopManagerCopy[language]
  const [items, setItems] = useState<ManagedShopProduct[] | null>(null)
  const [form, setForm] = useState(emptyForm)
  const [details, setDetails] = useState<ShopProductDetails>({})
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null)
  const [importResult, setImportResult] = useState<ShopImportResult | null>(null)
  const [pendingDelete, setPendingDelete] = useState<ManagedShopProduct | null>(null)
  const [editing, setEditing] = useState<{
    id: string; title: string; priceVnd: string; imageUrl: string
    details: ShopProductDetails; originalDetails: ShopProductDetails
  } | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  const reload = useCallback(async () => {
    try {
      setItems(await shopApi.listManaged())
    } catch {
      setMessage({ tone: 'error', text: copy.loadError })
    }
  }, [copy.loadError])

  useEffect(() => { void reload() }, [reload])

  const run = async (key: string, action: () => Promise<string | void>) => {
    setBusy(key)
    setMessage(null)
    try {
      const text = await action()
      if (text) setMessage({ tone: 'ok', text })
      await reload()
      onChanged()
    } catch (cause) {
      setMessage({ tone: 'error', text: language === 'vi' && cause instanceof Error ? cause.message : copy.saveError })
    } finally {
      setBusy('')
    }
  }

  const validDetails = (value: ShopProductDetails) => {
    if (value.collection !== 'local-workshop' || (value.maker?.trim() && value.origin?.trim())) return true
    setMessage({ tone: 'error', text: shopDetailsCopy[language].requiredLocal })
    return false
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!validDetails(details)) return
    void run('create', async () => {
      await shopApi.create({ ...form, details })
      setForm(emptyForm)
      setDetails({})
      return copy.added
    })
  }

  const importFile = (file: File) => {
    setImportResult(null)
    void run('import', async () => {
      const result = await shopApi.importFile(file)
      setImportResult(result)
    })
  }

  const startEdit = (item: ManagedShopProduct) => {
    const saved = item.details ?? {}
    setEditing({
      id: item.id, title: item.title, priceVnd: item.priceVnd === null ? '' : String(item.priceVnd),
      imageUrl: item.imageUrl ?? '', details: saved, originalDetails: saved,
    })
  }

  const saveEdit = (event: FormEvent) => {
    event.preventDefault()
    if (!editing || !validDetails(editing.details)) return
    const { id, details: editedDetails, originalDetails, ...input } = editing
    void run(id, async () => {
      await shopApi.update(id, editedDetails === originalDetails ? input : { ...input, details: editedDetails })
      setEditing(null)
      return copy.saved
    })
  }

  const field = (key: keyof typeof emptyForm, label: string, placeholder: string, required = false) => (
    <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
      {label}
      <input
        value={form[key]}
        required={required}
        placeholder={placeholder}
        onChange={event => setForm(current => ({ ...current, [key]: event.target.value }))}
        className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500"
      />
    </label>
  )

  return (
    <section className="mb-8 rounded-[26px] border border-black/[0.08] bg-white/70 p-4 shadow-xs sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-bold">{copy.title}</h2>
          <p className="text-xs text-ink/75">{copy.guide}</p>
          <a href={partnerPath} className="inline-flex min-h-11 items-center text-sm font-medium underline">{policyCopy[language].partners}</a>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={event => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) importFile(file)
          }}
        />
        <button
          type="button"
          disabled={busy === 'import'}
          onClick={() => fileInput.current?.click()}
          className="flex items-center gap-2 rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink/80 transition hover:bg-black/5 active:scale-95 disabled:opacity-50"
        >
          {busy === 'import' ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />} {copy.import}
        </button>
      </div>

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="sm:col-span-2">{field('affiliateUrl', copy.url, 'https://s.shopee.vn/...', true)}</div>
        <div className="sm:col-span-2 lg:col-span-3">{field('title', copy.name, '', true)}</div>
        {field('priceVnd', copy.price, '194000')}
        <div className="sm:col-span-2">{field('imageUrl', copy.image, 'https://down-vn.img.susercontent.com/file/...')}</div>
        {field('subId', copy.tracking, 'fitsy')}
        <ShopDetailsFields value={details} onChange={setDetails} language={language} />
        <button
          type="submit"
          disabled={busy === 'create'}
          className="flex items-center justify-center gap-2 self-end rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black active:scale-95 disabled:opacity-50"
        >
          {busy === 'create' ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} {copy.add}
        </button>
      </form>

      {message && (
        <p role={message.tone === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl px-3 py-2 text-xs ${message.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-sage-50 text-sage-800'}`}>
          {message.text}
        </p>
      )}
      {importResult && (
        <div role="status" className="mt-3 rounded-xl bg-sage-50 px-3 py-2 text-xs text-sage-900">
          {copy.summary(importResult.created, importResult.duplicates, importResult.errors.length)}
          {importResult.errors.length > 0 && (
            <ul className="mt-1 max-h-32 list-disc overflow-y-auto pl-5 text-red-700">
              {importResult.errors.map(item => <li key={item.row}>{copy.row(item.row)}. {language === 'vi' ? item.message : copy.saveError}</li>)}
            </ul>
          )}
        </div>
      )}

      <div className="mt-5">
        {!items ? (
          <div className="grid h-20 place-items-center text-ink/40"><Loader2 className="animate-spin" size={18} /></div>
        ) : items.length === 0 ? (
          <p className="text-center text-xs text-ink/70">{copy.empty}</p>
        ) : (
          <ul className="divide-y divide-black/[0.06]">
            {items.map(item => editing?.id === item.id ? (
              <li key={item.id} className="py-3">
                <form onSubmit={saveEdit} className="grid gap-2.5 sm:grid-cols-2">
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60 sm:col-span-2">
                    {copy.name}
                    <input required value={editing.title} onChange={event => setEditing({ ...editing, title: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
                    {copy.price}
                    <input value={editing.priceVnd} placeholder="194000" onChange={event => setEditing({ ...editing, priceVnd: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <label className="flex flex-col gap-1 text-xs font-semibold text-ink/60">
                    {copy.image}
                    <input value={editing.imageUrl} placeholder="https://down-vn.img.susercontent.com/file/..." onChange={event => setEditing({ ...editing, imageUrl: event.target.value })} className="rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-ink outline-none transition focus:border-sage-500" />
                  </label>
                  <ShopDetailsFields value={editing.details} onChange={details => setEditing({ ...editing, details })} language={language} />
                  <div className="flex justify-end gap-2 sm:col-span-2">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-full border border-black/10 bg-white px-4 py-2 text-xs font-bold text-ink/70 transition hover:bg-black/5 active:scale-95">{copy.cancel}</button>
                    <button type="submit" disabled={busy === item.id} className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white transition hover:bg-black active:scale-95 disabled:opacity-50">
                      {busy === item.id && <Loader2 size={13} className="animate-spin" />} {copy.save}
                    </button>
                  </div>
                </form>
              </li>
            ) : (
              <li key={item.id} className={`flex items-center gap-3 py-2.5 ${item.status === 'hidden' ? 'opacity-55' : ''}`}>
                <div className="size-12 shrink-0 overflow-hidden rounded-xl"><ProductImage src={item.imageUrl} alt={item.title} /></div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                  <p className="flex flex-wrap items-center gap-x-3 text-[11px] text-ink/45">
                    {item.priceVnd !== null && <span>{formatVnd(item.priceVnd, language)}</span>}
                    <span className="flex items-center gap-1"><MousePointerClick size={11} />{copy.clicks(item.clickCount)}</span>
                    {item.subId && <span>{copy.tracking} {item.subId}</span>}
                    <a href={item.affiliateUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-ink"><Link2 size={11} />{copy.link}</a>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => startEdit(item)}
                  className="grid size-8 place-items-center rounded-full text-ink/50 transition hover:bg-black/5 hover:text-ink"
                  aria-label={copy.edit}
                  title={copy.edit}
                >
                  <Pencil size={16} />
                </button>
                <button
                  type="button"
                  disabled={busy === item.id}
                  onClick={() => void run(item.id, () => shopApi.setStatus(item.id, item.status === 'active' ? 'hidden' : 'active'))}
                  className="grid size-8 place-items-center rounded-full text-ink/50 transition hover:bg-black/5 hover:text-ink"
                  aria-label={item.status === 'active' ? copy.hide : copy.show}
                  title={item.status === 'active' ? copy.hide : copy.show}
                >
                  {item.status === 'active' ? <Eye size={16} /> : <EyeOff size={16} />}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDelete(item)}
                  className="grid size-8 place-items-center rounded-full text-ink/50 transition hover:bg-red-50 hover:text-red-600"
                  aria-label={copy.remove}
                >
                  <Trash2 size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title={copy.remove}
        description={copy.confirm(pendingDelete?.title ?? '')}
        confirmLabel={copy.remove}
        cancelLabel={copy.cancel}
        isBusy={busy === pendingDelete?.id}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          const target = pendingDelete
          if (!target) return
          void run(target.id, () => shopApi.remove(target.id)).then(() => setPendingDelete(null))
        }}
      />
    </section>
  )
}
