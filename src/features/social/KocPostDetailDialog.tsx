import { AlertCircle, BadgeCheck, Bookmark, ExternalLink, Flag, Heart, Loader2, MoreHorizontal, ShoppingBag, Sparkles, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { KocFeedItem, KocFeedPost, KocReportResult } from '../../../server/koc/types'
import { KocApiError, kocApi } from '../../services/koc-api'
import { formatVnd } from '../../services/shop-api'
import { Avatar } from '../../shared/components/Avatar'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { usernameHandle } from '../../shared/social/username'
import { tagLabel } from '../koc/koc-post-utils'
import { KocItemReportSheet } from './KocItemReportSheet'
import { useDialogLayer } from './use-dialog-layer'
import { t } from '../../i18n'
import { safeExternalHref } from '../../lib/safe-url'

export type KocPostDetailProps = {
  postId: string
  onClose: () => void
  /** "Phối lại": đưa các món còn bán vào khay "Từ bài KOC" của phòng thử. Không truyền thì ẩn nút. */
  onRemix?: (post: KocFeedPost) => void
  /** Bấm tên KOC. Không truyền thì tên không bấm được (vd. đang ở chính hồ sơ KOC). */
  onOpenProfile?: (id: string) => void
  onSavedChange?: (postId: string, saved: boolean) => void
  /** Bài vừa tạm ẩn vì đủ số người báo sai sản phẩm. */
  onHidden?: (postId: string) => void
  onWishlistChange?: (productId: string, wishlisted: boolean) => void
}

const pill = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3.5 text-xs font-bold transition disabled:opacity-45'

/** Chi tiết bài KOC cho người xem: ảnh, món kèm link mua, lưu, báo sản phẩm sai và "Phối lại". */
export function KocPostDetailDialog({ postId, onClose, onRemix, onOpenProfile, onSavedChange, onHidden, onWishlistChange }: KocPostDetailProps) {
  const dialog = useRef<HTMLElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const moreButtons = useRef(new Map<number, HTMLButtonElement>())
  const titleId = useId()
  const [post, setPost] = useState<KocFeedPost | null>(null)
  const [error, setError] = useState<{ message: string; gone: boolean } | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [zoom, setZoom] = useState<string | null>(null)
  const [menuFor, setMenuFor] = useState<number | null>(null)
  const [reportFor, setReportFor] = useState<number | null>(null)
  const [savingPost, setSavingPost] = useState(false)
  const [savingItem, setSavingItem] = useState<number | null>(null)
  const [actionError, setActionError] = useState('')
  const [hiddenNotice, setHiddenNotice] = useState(false)

  useEffect(() => {
    let active = true
    setError(null)
    kocApi.feedPost(postId).then((value) => { if (active) setPost(value) }).catch((cause: unknown) => {
      if (!active) return
      const gone = cause instanceof KocApiError && cause.status === 404
      setError({ gone, message: gone ? t('Bài không còn hiển thị.') : cause instanceof Error ? cause.message : t('Không tải được bài.') })
    })
    return () => { active = false }
  }, [postId, reloadKey])

  const closeMenu = (restoreFocus = true) => {
    const current = menuFor
    setMenuFor(null)
    if (current !== null && restoreFocus) requestAnimationFrame(() => moreButtons.current.get(current)?.focus())
  }

  // Escape: đóng menu trước, rồi mới đóng hộp thoại. Sheet báo cáo và ảnh phóng to tự xử lý phím của chúng.
  useDialogLayer(dialog, {
    enabled: reportFor === null && zoom === null,
    onEscape: () => { if (menuFor !== null) closeMenu(); else onClose() },
    initialFocus: closeButton,
  })

  // Ảnh phóng to: Escape chỉ đóng ảnh. Bắt ở pha capture và dừng lan truyền để hồ sơ (UserProfileModal) bên dưới không đóng theo.
  useEffect(() => {
    if (zoom === null) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      event.preventDefault()
      setZoom(null)
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [zoom])

  useEffect(() => {
    if (menuFor === null) return
    const onPointer = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('[data-koc-item-menu]')) setMenuFor(null)
    }
    document.addEventListener('mousedown', onPointer)
    return () => document.removeEventListener('mousedown', onPointer)
  }, [menuFor])

  const patchItem = (position: number, patch: (item: KocFeedItem) => KocFeedItem) => {
    setPost((current) => current && { ...current, items: current.items.map((item) => item.position === position ? patch(item) : item) })
  }

  const toggleSave = async () => {
    if (!post || savingPost) return
    const next = !post.saved
    setSavingPost(true)
    setActionError('')
    try {
      const saved = next ? await kocApi.savePost(post.id) : await kocApi.unsavePost(post.id)
      setPost((current) => current && { ...current, saved })
      onSavedChange?.(post.id, saved)
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t('Không lưu được bài.'))
    } finally {
      setSavingPost(false)
    }
  }

  const toggleWishlist = async (item: KocFeedItem) => {
    if (!post || !item.product || savingItem !== null) return
    const product = item.product
    setSavingItem(item.position)
    setActionError('')
    try {
      const wishlisted = product.wishlisted ? await kocApi.removeWishlist(product.id) : await kocApi.addWishlist(product.id, post.id)
      // Cùng sản phẩm có thể xuất hiện ở nhiều món: cập nhật tất cả.
      setPost((current) => current && { ...current, items: current.items.map((entry) => entry.product?.id === product.id ? { ...entry, product: { ...entry.product, wishlisted } } : entry) })
      onWishlistChange?.(product.id, wishlisted)
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : t('Không lưu được sản phẩm.'))
    } finally {
      setSavingItem(null)
    }
  }

  const handleReported = (position: number, result: KocReportResult) => {
    patchItem(position, (item) => ({ ...item, reportedByMe: true }))
    if (result.hidden && post) {
      setHiddenNotice(true)
      onHidden?.(post.id)
    }
  }

  const closeReport = () => {
    const position = reportFor
    setReportFor(null)
    if (position !== null) requestAnimationFrame(() => moreButtons.current.get(position)?.focus())
  }

  const remixable = post ? post.items.some((item) => item.product) : false
  const tags = post ? [...post.styleTags, ...post.occasionTags] : []
  const reportItem = post && reportFor !== null ? post.items.find((item) => item.position === reportFor) : undefined
  const handle = post ? usernameHandle(post.owner.username) : null

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 backdrop-blur-sm sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <section
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={!post && !error}
        className="flex max-h-[94dvh] w-full max-w-xl flex-col overflow-hidden rounded-t-[28px] bg-white shadow-2xl sm:max-h-[calc(100dvh-3rem)] sm:rounded-[28px]"
      >
        <header className="flex items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-3">
          <h2 id={titleId} className="min-w-0 truncate font-display text-base font-bold text-ink">{post?.title || t('Bài KOC')}</h2>
          <button ref={closeButton} type="button" onClick={onClose} aria-label={t('Đóng')} className="grid size-9 shrink-0 place-items-center rounded-full bg-black/[0.05] text-ink/60 hover:bg-black/10">
            <X size={18} />
          </button>
        </header>

        {error ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-3 px-6 py-10 text-center" role="status">
            <AlertCircle size={28} className={error.gone ? 'text-ink/50' : 'text-red-500'} aria-hidden="true" />
            <div>
              <p className="font-bold text-ink">{error.message}</p>
              <p className="mt-1 text-xs leading-5 text-ink/65">{error.gone ? t('Bài có thể đã bị gỡ hoặc đang được kiểm tra lại.') : t('Kiểm tra kết nối rồi thử lại nhé.')}</p>
            </div>
            {!error.gone && <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white hover:bg-black">{t('Thử lại')}</button>}
          </div>
        ) : !post ? (
          <div className="flex min-h-64 flex-col items-center justify-center gap-3 text-ink/65" role="status">
            <Loader2 size={26} className="animate-spin" aria-hidden="true" />
            <p className="text-sm font-medium">{t('Đang tải bài…')}</p>
          </div>
        ) : (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto">
              <div className="flex items-center gap-3 px-5 py-3">
                <Avatar name={post.owner.name} src={post.owner.avatar} className="size-10" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1 text-sm font-bold text-ink">
                    {onOpenProfile
                      ? <button type="button" onClick={() => onOpenProfile(post.owner.id)} className="min-w-0 truncate text-left hover:underline">{post.owner.name}</button>
                      : <span className="min-w-0 truncate">{post.owner.name}</span>}
                    <BadgeCheck size={15} className="shrink-0 text-violet-500" aria-label="KOL/KOC" />
                  </p>
                  {handle && <p className="truncate text-xs text-ink/65">{handle}</p>}
                </div>
                {post.hasCommission && <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">{t('Có hoa hồng')}</span>}
              </div>

              <div className={`grid gap-0.5 bg-black/[0.04] ${post.imageUrls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {post.imageUrls.map((src, index) => (
                  <button key={src} type="button" onClick={() => setZoom(src)} className="min-w-0 bg-sage-50" aria-label={t('Phóng to ảnh {0}', index + 1)}>
                    <img src={src} alt={t('Ảnh {0} của {1}', index + 1, post.owner.name)} loading="lazy" decoding="async" className={`w-full object-contain ${post.imageUrls.length === 1 ? 'max-h-[520px]' : 'h-56 sm:h-72'}`} />
                  </button>
                ))}
              </div>

              <div className="space-y-4 px-5 py-4">
                {post.caption.trim() && <p className="whitespace-pre-line text-sm leading-6 text-ink/80">{post.caption}</p>}
                {tags.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5" aria-label={t('Thẻ phong cách và dịp')}>
                    {tags.map((tag, index) => <li key={`${tag}-${index}`} className="rounded-full bg-sage-50 px-2.5 py-1 text-[11px] font-semibold text-sage-700">#{tagLabel(tag)}</li>)}
                  </ul>
                )}
                {post.affiliateDisclosed && (
                  <p className="rounded-2xl bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
                    <b>{t('Có hoa hồng:')}</b>{' '}{t('KOC có thể nhận hoa hồng khi bạn mua qua link trong bài. Giá của bạn không đổi.')}</p>
                )}

                <div>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-ink/65"><ShoppingBag size={14} aria-hidden="true" />{t('Món trong outfit')}</h3>
                  {post.items.length === 0 ? <p className="text-sm text-ink/65">{t('Bài chưa gắn món nào.')}</p> : (
                    <ul className="space-y-2">
                      {post.items.map((item) => {
                        const price = item.product ? formatVnd(item.product.priceVnd) : null
                        const wishlisted = Boolean(item.product?.wishlisted)
                        return (
                          <li key={item.position} className="flex items-center gap-3 rounded-2xl border border-black/[0.07] p-2">
                            {item.product?.imageUrl
                              ? <img src={item.product.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" className="size-14 shrink-0 rounded-xl bg-sage-50 object-cover" />
                              : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-sage-50 text-sage-700"><ShoppingBag size={18} aria-hidden="true" /></span>}
                            <div className="min-w-0 flex-1">
                              <p className="flex flex-wrap items-center gap-1.5 text-sm font-bold text-ink">
                                <span className="min-w-0 break-words">{item.label}</span>
                                {item.matchLevel === 'similar' && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">{t('Món tương tự')}</span>}
                              </p>
                              <p className="truncate text-xs text-ink/70">
                                {item.product ? item.product.title : t('Sản phẩm tạm hết')}
                                {price ? ` · ${price}` : ''}
                                {post.imageUrls.length > 1 ? t(' · Ảnh {0}', item.imageIndex + 1) : ''}
                              </p>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {item.product && !post.isOwner && (
                                  <button
                                    type="button"
                                    aria-pressed={wishlisted}
                                    aria-label={t('Lưu {0} vào Muốn mua', item.label)}
                                    disabled={savingItem !== null || hiddenNotice}
                                    onClick={() => void toggleWishlist(item)}
                                    className={`${pill} min-h-8 px-3 text-xs ${wishlisted ? 'bg-sage-700 text-white' : 'border border-black/[0.1] bg-white text-ink/75 hover:border-black/25'}`}
                                  >
                                    {savingItem === item.position ? <Loader2 size={12} className="animate-spin" aria-hidden="true" /> : <Heart size={12} aria-hidden="true" className={wishlisted ? 'fill-current' : undefined} />}
                                    {wishlisted ? t('Đã lưu') : t('Lưu')}
                                  </button>
                                )}
                                {item.product && (
                                  <a
                                    href={safeExternalHref(item.product.buyUrl)}
                                    target="_blank"
                                    rel="noopener noreferrer sponsored"
                                    className={`${pill} min-h-8 bg-ink px-3 text-xs text-white hover:bg-black`}
                                    aria-label={t('Mua {0} (mở tab mới)', item.label)}
                                  >
                                    {t('Mua')} <ExternalLink size={11} aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </div>
                            {!post.isOwner && (
                              <div className="relative self-start" data-koc-item-menu>
                                <button
                                  ref={(node) => { if (node) moreButtons.current.set(item.position, node); else moreButtons.current.delete(item.position) }}
                                  type="button"
                                  aria-label={t('Tuỳ chọn khác cho {0}', item.label)}
                                  aria-haspopup="menu"
                                  aria-expanded={menuFor === item.position}
                                  onClick={() => setMenuFor(menuFor === item.position ? null : item.position)}
                                  className="grid size-8 place-items-center rounded-full text-ink/50 hover:bg-black/[0.06] hover:text-ink"
                                >
                                  <MoreHorizontal size={17} />
                                </button>
                                {menuFor === item.position && (
                                  <div role="menu" aria-label={t('Tuỳ chọn cho {0}', item.label)} className="absolute right-0 top-9 z-10 w-56 rounded-2xl border border-black/[0.08] bg-white p-1.5 shadow-xl">
                                    <button
                                      type="button"
                                      role="menuitem"
                                      autoFocus
                                      disabled={item.reportedByMe || hiddenNotice}
                                      onClick={() => { closeMenu(false); setReportFor(item.position) }}
                                      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs font-semibold text-ink/80 hover:bg-black/[0.05] disabled:cursor-not-allowed disabled:opacity-50"
                                    >
                                      <Flag size={14} aria-hidden="true" />
                                      {item.reportedByMe ? t('Bạn đã báo món này') : t('Báo sản phẩm không đúng')}
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>
            </div>

            <footer className="space-y-2 border-t border-black/[0.06] px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
              {hiddenNotice && <p role="status" className="rounded-2xl bg-sage-50 px-3 py-2 text-xs font-semibold text-sage-700">{t('Cảm ơn bạn, Fitsy sẽ kiểm tra. Bài tạm ẩn trong lúc chờ duyệt lại.')}</p>}
              {actionError && <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">{actionError}</p>}
              {post.isOwner && <p className="text-xs leading-5 text-ink/65">{t('Đây là bài của bạn. Người xem có thể lưu bài, lưu món và báo nếu sản phẩm không đúng.')}</p>}
              {!remixable && onRemix && <p className="text-xs text-ink/65">{t('Các món trong bài đang tạm hết, chưa phối lại được.')}</p>}
              <div className="flex flex-wrap items-center justify-end gap-2">
                {!post.isOwner && (
                  <button
                    type="button"
                    aria-pressed={post.saved}
                    disabled={savingPost || hiddenNotice}
                    onClick={() => void toggleSave()}
                    className={`${pill} min-h-10 px-4 ${post.saved ? 'bg-sage-700 text-white' : 'border border-black/[0.12] bg-white text-ink hover:border-black/30'}`}
                  >
                    {savingPost ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Bookmark size={14} aria-hidden="true" className={post.saved ? 'fill-current' : undefined} />}
                    {post.saved ? t('Đã lưu bài') : t('Lưu bài')}
                  </button>
                )}
                {onRemix && (
                  <button
                    type="button"
                    disabled={!remixable || hiddenNotice}
                    onClick={() => onRemix(post)}
                    className={`${pill} min-h-10 bg-[#16171b] px-5 text-white shadow-md hover:bg-black`}
                  >
                    <Sparkles size={14} aria-hidden="true" />{' '}{t('Phối lại')}</button>
                )}
              </div>
            </footer>
          </>
        )}
      </section>

      {post && reportItem && (
        <KocItemReportSheet postId={post.id} item={reportItem} onClose={closeReport} onReported={handleReported} />
      )}
      <ImageLightbox open={Boolean(zoom)} src={zoom ?? ''} alt={post ? t('Ảnh bài của {0}', post.owner.name) : t('Ảnh bài KOC')} onClose={() => setZoom(null)} />
    </div>,
    document.body,
  )
}
