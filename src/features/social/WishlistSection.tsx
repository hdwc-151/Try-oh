import { AlertCircle, ExternalLink, Heart, ImageOff, Loader2, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { WishlistItem } from '../../../server/koc/types'
import { kocApi } from '../../services/koc-api'
import { formatVnd } from '../../services/shop-api'
import { t } from '../../i18n'
import { safeExternalHref } from '../../lib/safe-url'

/**
 * "Muốn mua": sản phẩm người dùng đã bấm "Lưu" trong bài KOC, mới lưu nhất trước.
 * reloadKey: tăng lên khi danh sách đổi ở chỗ khác (vd. hộp thoại chi tiết bài) để tải lại.
 * onOpenPost: mở bài KOC đã lưu sản phẩm từ đó.
 */
export function WishlistSection({ reloadKey = 0, onOpenPost }: { reloadKey?: number; onOpenPost?: (postId: string) => void }) {
  const [items, setItems] = useState<WishlistItem[] | null>(null)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let active = true
    setError('')
    kocApi.wishlist().then((list) => { if (active) setItems(list) }).catch((cause: unknown) => {
      if (active) setError(cause instanceof Error ? cause.message : t('Không tải được danh sách muốn mua.'))
    })
    return () => { active = false }
  }, [reloadKey, retry])

  const remove = async (item: WishlistItem) => {
    if (removing) return
    setRemoving(item.productId)
    setActionError('')
    try {
      await kocApi.removeWishlist(item.productId)
      setItems((current) => current?.filter((entry) => entry.productId !== item.productId) ?? current)
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t('Không bỏ lưu được sản phẩm.'))
    } finally {
      setRemoving(null)
    }
  }

  return (
    <section className="mt-7" aria-labelledby="wishlist-heading">
      <div className="mb-3 flex items-center gap-2">
        <Heart size={16} className="text-ink/60" aria-hidden="true" />
        <h2 id="wishlist-heading" className="font-display text-base font-bold text-ink">{t('Muốn mua')}</h2>
        {items && items.length > 0 && <span className="text-xs font-semibold text-ink/65">{items.length}{' '}{t('món')}</span>}
      </div>

      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
          <span className="min-w-0 flex-1">{error}</span>
          <button type="button" onClick={() => setRetry((value) => value + 1)} className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-red-700 shadow-sm">{t('Thử lại')}</button>
        </div>
      ) : !items ? (
        <div role="status" className="flex items-center gap-2 py-6 text-sm text-ink/65">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />{' '}{t('Đang tải danh sách muốn mua…')}</div>
      ) : items.length === 0 ? (
        <p role="status" className="rounded-2xl border border-dashed border-black/10 bg-panel/60 px-4 py-5 text-center text-xs leading-5 text-ink/65">{t('Chưa có món nào. Bấm "Lưu" ở món trong bài KOC để xem lại ở đây.')}</p>
      ) : (
        <>
          {actionError && <p role="alert" className="mb-2 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{actionError}</p>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5" aria-label={t('Sản phẩm muốn mua')}>
            {items.map((item) => (
              <li key={item.productId} className="flex flex-col overflow-hidden rounded-2xl border border-black/[0.08] bg-white">
                <div className="relative aspect-square bg-sage-50">
                  <ProductImage src={item.imageUrl} />
                  {!item.available && <span className="absolute left-2 top-2 rounded-full bg-black/65 px-2 py-0.5 text-[11px] font-bold text-white">{t('Hết hàng')}</span>}
                  <button
                    type="button"
                    onClick={() => void remove(item)}
                    disabled={removing !== null}
                    aria-label={t('Bỏ lưu {0}', item.title)}
                    className="absolute right-2 top-2 grid size-8 place-items-center rounded-full bg-white/90 text-ink/70 shadow-sm transition hover:bg-white hover:text-ink disabled:opacity-50"
                  >
                    {removing === item.productId ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <X size={14} aria-hidden="true" />}
                  </button>
                </div>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <p className="line-clamp-2 text-xs font-bold leading-5 text-ink">{item.title}</p>
                  {item.priceVnd !== null && <p className="text-xs font-semibold text-ink/70">{formatVnd(item.priceVnd)}</p>}
                  <div className="mt-auto flex flex-wrap items-center gap-1.5 pt-1.5">
                    {item.available && (
                      <a
                        href={safeExternalHref(item.buyUrl)}
                        target="_blank"
                        rel="noopener noreferrer sponsored"
                        aria-label={t('Mua {0} (mở tab mới)', item.title)}
                        className="inline-flex min-h-8 items-center gap-1 rounded-full bg-ink px-3 text-xs font-bold text-white hover:bg-black"
                      >
                        Mua <ExternalLink size={11} aria-hidden="true" />
                      </a>
                    )}
                    {item.sourcePostId && onOpenPost && (
                      <button type="button" onClick={() => onOpenPost(item.sourcePostId!)} className="min-h-8 rounded-full px-2 text-xs font-semibold text-sage-700 underline underline-offset-4">{t('Xem bài')}</button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

function ProductImage({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) return <span className="grid size-full place-items-center text-ink/65"><ImageOff size={22} aria-hidden="true" /></span>
  return <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} className="size-full object-cover" />
}
