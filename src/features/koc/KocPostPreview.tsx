import { ShoppingBag, X } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { GarmentCategory } from '../../../server/garments/garment'
import type { KocItemProduct, KocMatchLevel } from '../../../server/koc/types'
import { formatVnd } from '../../services/shop-api'
import { Avatar } from '../../shared/components/Avatar'
import { kocCategoryLabel, tagLabel } from './koc-post-utils'
import { t } from '../../i18n'

export type KocPreviewData = {
  ownerName: string
  title: string
  caption: string
  imageUrls: string[]
  styleTags: string[]
  occasionTags: string[]
  affiliateDisclosed: boolean
  items: Array<{ key: string; label: string; imageIndex: number; matchLevel: KocMatchLevel; category?: GarmentCategory | null; product: KocItemProduct | null }>
}

/** Mô phỏng cách người xem thấy bài: ảnh, tiêu đề, nội dung và danh sách món có link mua. */
export function KocPostPreview({ data, onClose }: { data: KocPreviewData; onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeButton.current?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [onClose])

  const tags = [...data.styleTags, ...data.occasionTags]

  return createPortal(
    <div
      className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-3 backdrop-blur-sm sm:p-6"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="koc-preview-title"
        className="flex max-h-[calc(100dvh-1.5rem)] w-full max-w-lg flex-col overflow-hidden rounded-[28px] bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-black/[0.06] px-5 py-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-sage-700">{t('Xem trước')}</p>
            <h2 id="koc-preview-title" className="font-display text-base font-bold">{t('Trên bảng tin, người xem sẽ thấy bài như sau')}</h2>
          </div>
          <button ref={closeButton} type="button" onClick={onClose} aria-label={t('Đóng xem trước')} className="grid size-9 place-items-center rounded-full bg-black/[0.05] hover:bg-black/10">
            <X size={18} />
          </button>
        </header>
        <div className="min-h-0 overflow-y-auto">
          <div className="flex items-center gap-3 px-5 py-3">
            <Avatar name={data.ownerName} src="" className="size-9" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold">{data.ownerName}</p>
              {data.affiliateDisclosed && <p className="text-xs text-ink/65">{t('Bài có link tiếp thị liên kết')}</p>}
            </div>
          </div>
          <div className={`grid gap-0.5 bg-black/[0.04] ${data.imageUrls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {data.imageUrls.map((src, index) => (
              <img key={src} src={src} alt={t('Ảnh {0}', index + 1)} className={`w-full bg-sage-50 object-contain ${data.imageUrls.length === 1 ? 'max-h-[420px]' : 'h-56'}`} />
            ))}
          </div>
          <div className="space-y-3 px-5 py-4">
            <h3 className="font-display text-lg font-bold leading-snug">{data.title.trim() || t('Chưa có tiêu đề')}</h3>
            {data.caption.trim() && <p className="whitespace-pre-line text-sm leading-6 text-ink/80">{data.caption}</p>}
            {tags.length > 0 && (
              <ul className="flex flex-wrap gap-1.5" aria-label={t('Thẻ phong cách và dịp')}>
                {tags.map((tag) => <li key={tag} className="rounded-full bg-sage-50 px-2.5 py-1 text-[11px] font-semibold text-sage-700">#{tagLabel(tag)}</li>)}
              </ul>
            )}
            <div>
              <h4 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/65"><ShoppingBag size={14} aria-hidden="true" />{t('Món trong outfit')}</h4>
              {data.items.length ? (
                <ul className="space-y-2">
                  {data.items.map((item) => {
                    const category = kocCategoryLabel(item.category)
                    return (
                      <li key={item.key} className="flex items-center gap-3 rounded-2xl border border-black/[0.07] p-2">
                        {item.product?.imageUrl
                          ? <img src={item.product.imageUrl} alt="" className="size-12 shrink-0 rounded-xl bg-sage-50 object-cover" />
                          : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-sage-50 text-sage-700"><ShoppingBag size={18} aria-hidden="true" /></span>}
                        <div className="min-w-0 flex-1">
                          <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                            <span className="truncate">{item.label || t('Món chưa đặt tên')}</span>
                            {item.matchLevel === 'similar' && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">{t('Món tương tự')}</span>}
                          </p>
                          <p className="truncate text-xs text-ink/70">
                            {item.product ? item.product.title : t('Chưa gắn sản phẩm')}
                            {item.product && formatVnd(item.product.priceVnd) ? ` · ${formatVnd(item.product.priceVnd)}` : ''}
                            {category ? ` · ${category}` : ''}
                            {data.imageUrls.length > 1 ? t(' · Ảnh {0}', item.imageIndex + 1) : ''}
                          </p>
                        </div>
                        {item.product && <span className="shrink-0 rounded-full bg-ink px-3 py-1.5 text-[11px] font-bold text-white">{t('Mua')}</span>}
                      </li>
                    )
                  })}
                </ul>
              ) : <p className="text-sm text-ink/65">{t('Chưa gắn món nào.')}</p>}
            </div>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  )
}
