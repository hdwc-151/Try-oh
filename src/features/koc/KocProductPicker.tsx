import { Check, Loader2, PackagePlus, ShoppingBag, X } from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import type { KocItemProduct } from '../../../server/koc/types'
import { formatVnd, shopApi } from '../../services/shop-api'
import { SearchField } from '../../shared/components/SearchField'
import { foldText, productStatusLabel } from './koc-post-utils'
import { t } from '../../i18n'

export function ProductThumb({ product, size = 'size-12' }: { product: KocItemProduct | null; size?: string }) {
  return product?.imageUrl
    ? <img src={product.imageUrl} alt="" className={`${size} shrink-0 rounded-xl bg-sage-50 object-cover`} />
    : <span className={`${size} grid shrink-0 place-items-center rounded-xl bg-sage-50 text-sage-700`}><ShoppingBag size={18} aria-hidden="true" /></span>
}

export function ProductStatusBadge({ product }: { product: KocItemProduct }) {
  if (product.status === 'active') return null
  const tone = product.status === 'pending' ? 'bg-amber-50 text-amber-800 ring-amber-200' : 'bg-red-50 text-red-700 ring-red-200'
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ring-1 ${tone}`}>{productStatusLabel[product.status]}</span>
}

type PickerProps = {
  products: KocItemProduct[] | null
  loadError: string
  onRetry: () => void
  onSelect: (product: KocItemProduct) => void
  onCreated: (product: KocItemProduct) => void
  onClose: () => void
}

/** Chọn sản phẩm để gắn cho một món, hoặc đề xuất sản phẩm mới (chờ duyệt). */
export function KocProductPicker({ products, loadError, onRetry, onSelect, onCreated, onClose }: PickerProps) {
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const listId = useId()

  const visible = useMemo(() => {
    if (!products) return []
    const needle = foldText(query)
    return needle ? products.filter((product) => foldText(product.title).includes(needle)) : products
  }, [products, query])

  return (
    <div className="mt-3 rounded-2xl border border-black/10 bg-canvas/60 p-3" role="group" aria-label={t('Chọn sản phẩm')}>
      <div className="mb-2 flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <SearchField label={t('Tìm sản phẩm')} placeholder={t('Tìm theo tên sản phẩm')} value={query} onChange={setQuery} />
        </div>
        <button type="button" onClick={onClose} aria-label={t('Đóng chọn sản phẩm')} className="grid size-11 shrink-0 place-items-center rounded-2xl hover:bg-black/5">
          <X size={18} />
        </button>
      </div>

      {loadError ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {loadError}{' '}
          <button type="button" onClick={onRetry} className="font-bold underline">{t('Thử lại')}</button>
        </div>
      ) : !products ? (
        <p className="flex items-center gap-2 px-1 py-3 text-sm text-ink/70" role="status"><Loader2 size={16} className="animate-spin" />{t('Đang tải sản phẩm…')}</p>
      ) : visible.length ? (
        <ul id={listId} className="max-h-72 space-y-1.5 overflow-y-auto" aria-label={t('Sản phẩm gắn được')}>
          {visible.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                onClick={() => onSelect(product)}
                className="flex w-full items-center gap-3 rounded-2xl border border-transparent bg-white p-2 text-left transition hover:border-sage-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sage-700"
              >
                <ProductThumb product={product} size="size-10" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{product.title}</span>
                  <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink/70">
                    {formatVnd(product.priceVnd) ?? t('Chưa có giá')}
                    {product.ownedByAdmin ? <span>· Fitsy</span> : <span>{t('· Của bạn')}</span>}
                    <ProductStatusBadge product={product} />
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 py-3 text-sm text-ink/70">
          {products.length ? t('Không thấy sản phẩm khớp từ khoá.') : t('Chưa có sản phẩm nào để gắn. Hãy đề xuất sản phẩm mới bên dưới.')}
        </p>
      )}

      {creating ? (
        <NewProductForm
          onCancel={() => setCreating(false)}
          onCreated={(product) => { setCreating(false); onCreated(product) }}
        />
      ) : (
        <button type="button" onClick={() => setCreating(true)} className="mt-3 flex items-center gap-2 rounded-full border border-dashed border-sage-500 px-4 py-2 text-xs font-bold text-sage-700 hover:bg-sage-50">
          <PackagePlus size={15} aria-hidden="true" />{t('Đề xuất sản phẩm mới')}</button>
      )}
    </div>
  )
}

function NewProductForm({ onCancel, onCreated }: { onCancel: () => void; onCreated: (product: KocItemProduct) => void }) {
  const [affiliateUrl, setAffiliateUrl] = useState('')
  const [title, setTitle] = useState('')
  const [priceVnd, setPriceVnd] = useState('')
  const [imageUrl, setImageUrl] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const field = 'mt-1 w-full rounded-xl border border-black/10 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sage-300'

  const save = async () => {
    if (!affiliateUrl.trim() || !title.trim()) {
      setError(t('Hãy nhập link tiếp thị Shopee và tên sản phẩm.'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const created = await shopApi.create({
        affiliateUrl: affiliateUrl.trim(),
        title: title.trim(),
        priceVnd: priceVnd.trim() || undefined,
        imageUrl: imageUrl.trim() || undefined,
      })
      onCreated({
        id: created.id,
        title: created.title,
        priceVnd: created.priceVnd,
        imageUrl: created.imageUrl,
        // Sản phẩm KOC đề xuất luôn chờ duyệt trước khi bán.
        status: created.status ?? 'pending',
        ownerId: created.ownerId,
        ownedByAdmin: false,
        buyUrl: `/go/${created.id}`,
      })
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thêm được sản phẩm.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mt-3 rounded-2xl border border-black/10 bg-white p-3" role="group" aria-label={t('Đề xuất sản phẩm mới')}>
      <p className="mb-2 text-xs leading-5 text-ink/70">{t('Sản phẩm mới cần được duyệt trước khi bán. Bạn vẫn gắn được vào bài ngay, bài chỉ đăng khi sản phẩm đã duyệt.')}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="text-xs font-semibold text-ink/70 sm:col-span-2">{t('Link tiếp thị Shopee')}<input value={affiliateUrl} onChange={(event) => setAffiliateUrl(event.target.value)} inputMode="url" placeholder="https://s.shopee.vn/…" className={field} />
        </label>
        <label className="text-xs font-semibold text-ink/70">{t('Tên sản phẩm')}<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={200} className={field} />
        </label>
        <label className="text-xs font-semibold text-ink/70">{t('Giá (đồng, không bắt buộc)')}<input value={priceVnd} onChange={(event) => setPriceVnd(event.target.value)} inputMode="numeric" className={field} />
        </label>
        <label className="text-xs font-semibold text-ink/70 sm:col-span-2">{t('Link ảnh sản phẩm (không bắt buộc)')}<input value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} inputMode="url" className={field} />
        </label>
      </div>
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-600">{error}</p>}
      <div className="mt-3 flex justify-end gap-2">
        <button type="button" onClick={onCancel} disabled={busy} className="rounded-full px-4 py-2 text-xs font-bold text-ink/70 hover:bg-black/5">{t('Huỷ')}</button>
        <button type="button" onClick={() => void save()} disabled={busy} className="flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-bold text-white disabled:opacity-50">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} aria-hidden="true" />}{t('Thêm và chọn')}</button>
      </div>
    </div>
  )
}
