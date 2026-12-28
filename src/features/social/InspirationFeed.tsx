import { AlertCircle, BadgeCheck, Bookmark, Loader2, Sparkles } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { featureEnabled } from '../../lib/features'
import { KOC_OCCASION_TAGS, KOC_STYLE_TAGS, type KocFeedCard } from '../../../server/koc/types'
import { kocApi, type InspirationScope } from '../../services/koc-api'
import { thumbnailProps } from '../../services/image-url'
import { Avatar } from '../../shared/components/Avatar'
import { t } from '../../i18n'

/** Thay đổi từ hộp thoại chi tiết (lưu/bỏ lưu, bài vừa tạm ẩn) áp lên thẻ đang hiện mà không tải lại. */
export type InspirationOverrides = Record<string, { saved?: boolean; hidden?: boolean }>

const PAGE_SIZE = 12

const chip = (active: boolean) => `shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${active ? 'bg-sage-700 text-white shadow-sm' : 'border border-black/10 bg-white text-ink/70 hover:border-black/25 hover:text-ink'}`

const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((value) => value !== id) : [...list, id])

const emptyText: Record<InspirationScope, { title: string; hint: string }> = {
  all: { title: t('Chưa có bài cảm hứng nào'), hint: t('Khi KOC đăng outfit mới, bài sẽ xuất hiện ở đây.') },
  following: { title: t('Chưa có bài từ KOC bạn theo dõi'), hint: t('Theo dõi KOC bạn thích để xem bài của họ ở đây.') },
  saved: { title: t('Bạn chưa lưu bài nào'), hint: t('Bấm "Lưu bài" trong một bài để xem lại sau.') },
}

/**
 * Bảng tin "Cảm hứng": bài đã đăng của mọi KOC, mới nhất trước, lọc theo phạm vi và thẻ phong cách/dịp.
 * koc: người xem là KOL/KOC (không theo dõi ai) nên ẩn lọc "Đang theo dõi".
 */
export function InspirationFeed({ koc = false, onOpenPost, onOpenProfile, overrides = {} }: {
  koc?: boolean
  onOpenPost: (id: string) => void
  onOpenProfile?: (id: string) => void
  overrides?: InspirationOverrides
}) {
  const [scope, setScope] = useState<InspirationScope>('all')
  const [styleTags, setStyleTags] = useState<string[]>([])
  const [occasionTags, setOccasionTags] = useState<string[]>([])
  const [items, setItems] = useState<KocFeedCard[]>([])
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [error, setError] = useState('')
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const request = useRef(0)

  const filterKey = `${scope}|${styleTags.join(',')}|${occasionTags.join(',')}`
  useEffect(() => {
    const id = ++request.current
    setStatus('loading')
    setMoreError('')
    // Lượt "Xem thêm" của bộ lọc cũ (nếu đang chạy) bị bỏ qua, nên mở khoá nút ngay tại đây.
    setLoadingMore(false)
    kocApi.inspiration({ scope, styleTags, occasionTags, limit: PAGE_SIZE }).then((page) => {
      if (id !== request.current) return
      setItems(page.items)
      setNextCursor(page.nextCursor)
      setStatus('ready')
    }).catch((cause: unknown) => {
      if (id !== request.current) return
      setError(cause instanceof Error ? cause.message : t('Không tải được bài cảm hứng.'))
      setStatus('error')
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterKey gom scope và hai danh sách thẻ
  }, [filterKey, reloadKey])

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return
    const id = request.current
    setLoadingMore(true)
    setMoreError('')
    try {
      const page = await kocApi.inspiration({ scope, styleTags, occasionTags, limit: PAGE_SIZE, cursor: nextCursor })
      if (id !== request.current) return
      setItems((current) => {
        const seen = new Set(current.map((item) => item.id))
        return [...current, ...page.items.filter((item) => !seen.has(item.id))]
      })
      setNextCursor(page.nextCursor)
    } catch (cause) {
      if (id === request.current) setMoreError(cause instanceof Error ? cause.message : t('Không tải thêm được.'))
    } finally {
      if (id === request.current) setLoadingMore(false)
    }
  }

  const shown = items
    .filter((item) => !overrides[item.id]?.hidden)
    .map((item) => (overrides[item.id]?.saved === undefined ? item : { ...item, saved: overrides[item.id]!.saved! }))
    .filter((item) => scope !== 'saved' || item.saved)
  const tagFiltered = styleTags.length > 0 || occasionTags.length > 0
  const scopes: Array<{ id: InspirationScope; label: string }> = [
    { id: 'all', label: t('Tất cả') },
    ...(koc || !featureEnabled('follow') ? [] : [{ id: 'following' as const, label: t('Đang theo dõi') }]),
    { id: 'saved', label: t('Đã lưu') },
  ]

  return (
    <section aria-label={t('Cảm hứng từ KOC')}>
      <div className="mb-5 space-y-2.5">
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('Phạm vi')}>
          {scopes.map((option) => (
            <button key={option.id} type="button" aria-pressed={scope === option.id} onClick={() => setScope(option.id)} className={chip(scope === option.id)}>
              {option.label}
            </button>
          ))}
        </div>
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label={t('Phong cách')}>
          {KOC_STYLE_TAGS.map((tag) => (
            <button key={tag.id} type="button" aria-pressed={styleTags.includes(tag.id)} onClick={() => setStyleTags((current) => toggle(current, tag.id))} className={chip(styleTags.includes(tag.id))}>
              {tag.label}
            </button>
          ))}
        </div>
        <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0" role="group" aria-label={t('Dịp')}>
          {KOC_OCCASION_TAGS.map((tag) => (
            <button key={tag.id} type="button" aria-pressed={occasionTags.includes(tag.id)} onClick={() => setOccasionTags((current) => toggle(current, tag.id))} className={chip(occasionTags.includes(tag.id))}>
              {tag.label}
            </button>
          ))}
          {tagFiltered && (
            <button type="button" onClick={() => { setStyleTags([]); setOccasionTags([]) }} className="shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold text-sage-700 underline underline-offset-4">{t('Bỏ lọc')}</button>
          )}
        </div>
      </div>

      {status === 'loading' ? (
        <div className="flex min-h-64 items-center justify-center text-ink/65" role="status">
          <div className="text-center">
            <Loader2 size={28} className="mx-auto mb-3 animate-spin" aria-hidden="true" />
            <p className="text-sm font-medium">{t('Đang tải bài cảm hứng…')}</p>
          </div>
        </div>
      ) : status === 'error' ? (
        <div className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-[22px] border border-red-200 bg-white/70 p-8 text-center" role="alert">
          <AlertCircle size={28} className="text-red-500" aria-hidden="true" />
          <div>
            <p className="font-bold text-ink">{t('Chưa tải được bài cảm hứng')}</p>
            <p className="mt-1 text-sm text-ink/65">{error}</p>
          </div>
          <button type="button" onClick={() => setReloadKey((key) => key + 1)} className="rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-black">{t('Thử lại')}</button>
        </div>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-[22px] border border-black/[0.07] bg-white/70 p-8 text-center sm:p-12" role="status">
          <span className="grid size-14 place-items-center rounded-2xl bg-sage-50 text-sage-700"><Sparkles size={26} strokeWidth={1.5} aria-hidden="true" /></span>
          <div>
            <h2 className="font-bold text-ink">{tagFiltered ? t('Không có bài hợp bộ lọc') : emptyText[scope].title}</h2>
            <p className="mt-1 text-xs leading-5 text-ink/65">{tagFiltered ? t('Thử bỏ bớt thẻ phong cách hoặc dịp.') : emptyText[scope].hint}</p>
          </div>
          {tagFiltered && <button type="button" onClick={() => { setStyleTags([]); setOccasionTags([]) }} className="rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-black">{t('Bỏ lọc')}</button>}
        </div>
      ) : (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label={t('Bài cảm hứng')}>
            {shown.map((card) => <InspirationCard key={card.id} card={card} onOpen={() => onOpenPost(card.id)} onOpenProfile={onOpenProfile} />)}
          </ul>
          <div className="mt-6 flex flex-col items-center gap-2">
            {moreError && <p role="alert" className="text-xs text-red-700">{moreError}</p>}
            {nextCursor && (
              <button type="button" onClick={() => void loadMore()} disabled={loadingMore} className="inline-flex items-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-sm font-bold text-ink shadow-sm transition hover:border-black/25 disabled:opacity-60">
                {loadingMore && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
                {loadingMore ? t('Đang tải…') : t('Xem thêm')}
              </button>
            )}
          </div>
        </>
      )}
    </section>
  )
}

function InspirationCard({ card, onOpen, onOpenProfile }: { card: KocFeedCard; onOpen: () => void; onOpenProfile?: (id: string) => void }) {
  const title = card.title.trim() || t('Outfit của {0}', card.owner.name)
  return (
    <li>
      <article className="h-full overflow-hidden rounded-[24px] border border-black/[0.07] bg-white shadow-sm transition hover:shadow-md">
        <button type="button" onClick={onOpen} className="group block w-full text-left" aria-label={t('Xem bài: {0}', title)}>
          <div className="relative aspect-[4/5] overflow-hidden bg-sage-50">
            <img {...thumbnailProps(card.coverUrl, '(min-width: 1024px) 340px, (min-width: 640px) 50vw, 100vw')} alt="" loading="lazy" decoding="async" className="size-full object-cover transition duration-300 group-hover:scale-[1.02]" />
            {card.imageCount > 1 && <span className="absolute right-2.5 top-2.5 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white">{card.imageCount}{' '}{t('ảnh')}</span>}
            {card.saved && <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white"><Bookmark size={10} className="fill-current" aria-hidden="true" />{t('Đã lưu')}</span>}
          </div>
          <p className="line-clamp-2 px-4 pt-3 text-sm font-bold leading-5 text-ink">{title}</p>
        </button>
        <div className="flex items-center gap-2 px-4 pb-4 pt-2">
          <Avatar name={card.owner.name} src={card.owner.avatar} className="size-7 text-[10px]" />
          <p className="flex min-w-0 flex-1 items-center gap-1 text-xs font-semibold text-ink/75">
            {onOpenProfile
              ? <button type="button" onClick={() => onOpenProfile(card.owner.id)} className="min-w-0 truncate text-left hover:underline">{card.owner.name}</button>
              : <span className="min-w-0 truncate">{card.owner.name}</span>}
            <BadgeCheck size={13} className="shrink-0 text-violet-500" aria-label="KOL/KOC" />
          </p>
          <span className="shrink-0 text-xs font-semibold text-ink/65">{card.itemCount}{' '}{t('món')}</span>
          {card.hasCommission && <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800 ring-1 ring-amber-200">{t('Có hoa hồng')}</span>}
        </div>
      </article>
    </li>
  )
}
