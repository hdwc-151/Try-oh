import { ExternalLink, ShoppingBag } from 'lucide-react'
import type { KocPublicPost } from '../../../server/koc/types'
import { formatVnd } from '../../services/shop-api'
import { tagLabel } from '../koc/koc-post-utils'
import { t } from '../../i18n'
import { safeExternalHref } from '../../lib/safe-url'

/** Công bố tiếp thị liên kết, hiện ngay dưới tên KOC. */
export function KocDisclosure({ koc }: { koc: KocPublicPost }) {
  if (!koc.affiliateDisclosed) return null
  return <p className="text-xs font-semibold text-amber-800">{t('Bài có link tiếp thị liên kết')}</p>
}

/** Thẻ phong cách/dịp và các món trong outfit của bài KOC, có nhãn "Món tương tự" và link mua. */
export function KocPostDetails({ koc, imageCount }: { koc: KocPublicPost; imageCount: number }) {
  const tags = [...koc.styleTags, ...koc.occasionTags]
  if (!tags.length && !koc.items.length) return null
  return (
    <div className="space-y-3 border-t border-black/[0.06] px-4 py-4 sm:px-5">
      {tags.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t('Thẻ phong cách và dịp')}>
          {tags.map((tag, index) => <li key={`${tag}-${index}`} className="rounded-full bg-sage-50 px-2.5 py-1 text-[11px] font-semibold text-sage-700">#{tagLabel(tag)}</li>)}
        </ul>
      )}
      {koc.items.length > 0 && (
        <div>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/65"><ShoppingBag size={14} aria-hidden="true" />{t('Món trong outfit')}</h3>
          <ul className="space-y-2">
            {koc.items.map((item, index) => {
              const price = item.product ? formatVnd(item.product.priceVnd) : null
              return (
                <li key={index} className="flex items-center gap-3 rounded-2xl border border-black/[0.07] p-2">
                  {item.product?.imageUrl
                    ? <img src={item.product.imageUrl} alt="" loading="lazy" className="size-12 shrink-0 rounded-xl bg-sage-50 object-cover" />
                    : <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-sage-50 text-sage-700"><ShoppingBag size={18} aria-hidden="true" /></span>}
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold">
                      <span className="min-w-0 break-words">{item.label}</span>
                      {item.matchLevel === 'similar' && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">{t('Món tương tự')}</span>}
                    </p>
                    <p className="truncate text-xs text-ink/70">
                      {item.product ? item.product.title : t('Sản phẩm tạm hết')}
                      {price ? ` · ${price}` : ''}
                      {imageCount > 1 ? t(' · Ảnh {0}', item.imageIndex + 1) : ''}
                    </p>
                  </div>
                  {item.product && (
                    <a
                      href={safeExternalHref(item.product.buyUrl)}
                      target="_blank"
                      rel="noopener noreferrer sponsored"
                      className="inline-flex shrink-0 items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-white hover:bg-black"
                      aria-label={`Mua ${item.label}`}
                    >
                      Mua <ExternalLink size={11} aria-hidden="true" />
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
