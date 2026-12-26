import { BarChart3, CircleStop, ImageIcon, Link2, ShoppingBag } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SharedOutfit, SocialPoll, SocialPost } from '../../../server/social/types'
import { kocApi } from '../../services/koc-api'
import { thumbnailProps } from '../../services/image-url'
import { audienceOption } from './PollAudience'
import { t } from '../../i18n'
import { pollTitle } from '../../shared/social/poll-title'
import { ModerationMenu, type MenuItem } from './ModerationMenu'
import type { Act } from './SocialPage'

/** Cho phép thao tác với từng bài trên trang cá nhân qua nút "…" ở góc thẻ. */
export type FeedActions = { me: string; act: Act; onBlocked?: () => void }

const cornerButton = 'grid size-8 place-items-center rounded-full bg-white/90 text-ink/60 shadow-sm backdrop-blur hover:bg-white hover:text-ink'

const copyItem = (link: string): MenuItem => ({
  label: t('Sao chép liên kết'),
  icon: <Link2 size={16}/>,
  onSelect: () => navigator.clipboard.writeText(link).then(() => t('Đã sao chép liên kết.'), () => t('Không sao chép được liên kết.')),
})

function PollMenu({ poll, actions, now }: { poll: SocialPoll; actions: FeedActions; now: number }) {
  const owner = poll.owner.id === actions.me
  const active = !poll.closed && poll.expiresAt > now
  const extra: MenuItem[] = [copyItem(`${location.origin}/bang-tin?poll=${encodeURIComponent(poll.id)}`)]
  if (owner && active) extra.push({ label: t('Kết thúc bình chọn'), icon: <CircleStop size={16}/>, onSelect: async () => { await actions.act('poll-close', { id: poll.id }) } })
  return <ModerationMenu ownerId={poll.owner.id} ownerName={poll.owner.name} me={actions.me} subject={{ kind: 'poll', id: poll.id }} act={actions.act}
    onDelete={owner ? () => actions.act('poll-delete', { id: poll.id }) : undefined} deleteLabel={t('Xoá bình chọn')}
    onBlocked={actions.onBlocked} extraItems={extra} buttonClassName={cornerButton} className="absolute right-2.5 top-2"/>
}

function PostMenu({ post, actions }: { post: SocialPost; actions: FeedActions }) {
  const owner = post.owner.id === actions.me
  return <ModerationMenu ownerId={post.owner.id} ownerName={post.owner.name} me={actions.me} subject={{ kind: 'post', id: post.id }} act={actions.act}
    onDelete={owner ? () => actions.act('post-delete', { id: post.id }) : undefined}
    onBlocked={actions.onBlocked} buttonClassName={cornerButton} className="absolute right-2 top-2"/>
}

const remaining = (poll: SocialPoll, now: number) => {
  if (poll.closed || poll.expiresAt <= now) return t('Đã kết thúc')
  const minutes = Math.max(1, Math.ceil((poll.expiresAt - now) / 60000))
  return minutes >= 60 ? t('Còn {0} giờ {1} phút', Math.floor(minutes / 60), minutes % 60) : t('Còn {0} phút', minutes)
}

/** Thẻ bình chọn rút gọn trên trang cá nhân; bấm để mở bình chọn đầy đủ trên Bảng tin. */
export function PollSummary({ poll, now = Date.now(), actions }: { poll: SocialPoll; now?: number; actions?: FeedActions }) {
  const card = (
    <a href={`/bang-tin?poll=${encodeURIComponent(poll.id)}`} className="block rounded-[20px] border border-black/[0.07] bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md">
      <p className={`flex items-center gap-1.5 text-xs text-ink/65 ${actions ? 'pr-9' : ''}`}>
        <BarChart3 size={12} className="text-sage-700" />
        <span className="font-bold text-sage-700">{t('Bình chọn')}</span>
        <span aria-hidden="true">·</span> {remaining(poll, now)}
        {poll.audience && <><span aria-hidden="true">·</span> {audienceOption(poll.audience).label.replace('…', '')}</>}
      </p>
      <h3 className="mt-1.5 font-bold text-ink">{pollTitle(poll.title)}</h3>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {poll.outfits.slice(0, 3).map((outfit, index) => (
          <img key={outfit.id} {...thumbnailProps(outfit.frontImageUrl)} alt={t('Phương án {0}', index + 1)} loading="lazy" decoding="async" className="aspect-[3/4] w-full rounded-xl bg-[#f1f0eb] object-cover" />
        ))}
      </div>
      <p className="mt-2.5 text-xs text-ink/65">{poll.votes.length}{' '}{t('phiếu')}</p>
    </a>
  )
  if (!actions) return card
  return <div className="relative">{card}<PollMenu poll={poll} actions={actions} now={now}/></div>
}

/**
 * Bài của KOL/KOC đã đăng qua KOC Studio (số món theo id bài). Chỉ hỏi máy chủ khi có bài của KOC
 * và trang cho phép mở chi tiết; bài cũ đăng trước KOC Studio không có trong kết quả nên vẫn chỉ phóng to ảnh.
 */
function useKocPostItems(posts: SocialPost[], enabled: boolean) {
  const [items, setItems] = useState<Record<string, number>>({})
  const ids = enabled ? posts.filter(post => post.owner.koc).map(post => post.id).slice(0, 60).join(',') : ''
  useEffect(() => {
    if (!ids) { setItems({}); return }
    let active = true
    kocApi.feedPosts(ids.split(',')).then(list => {
      if (active) setItems(Object.fromEntries(list.map(post => [post.id, post.items.length])))
    }).catch(() => undefined)
    return () => { active = false }
  }, [ids])
  return items
}

/** onOpenKocPost: bấm ô bài KOC thì mở chi tiết bài (món, link mua, Phối lại) thay vì chỉ phóng to ảnh. */
export function ProfileFeed({ polls, posts, onZoom, onOpenKocPost, actions, empty = t('Chưa có bài đăng nào.') }: { polls: SocialPoll[]; posts: SocialPost[]; onZoom: (src: string) => void; onOpenKocPost?: (id: string) => void; actions?: FeedActions; empty?: string }) {
  const imagePosts = posts.filter(post => post.imageUrls.length > 0)
  const kocItems = useKocPostItems(imagePosts, Boolean(onOpenKocPost))
  if (!polls.length && !imagePosts.length) return <EmptyState text={empty} />
  return (
    <div className="space-y-4">
      {polls.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{[...polls].sort((a, b) => b.createdAt - a.createdAt).map(poll => <PollSummary key={poll.id} poll={poll} actions={actions} />)}</div>}
      {imagePosts.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {imagePosts.map(post => {
            const itemCount = kocItems[post.id]
            const kocPost = onOpenKocPost && itemCount !== undefined
            const label = post.caption || t('Bài đăng')
            return (
              <div key={post.id} className="relative">
              <button
                type="button"
                onClick={() => kocPost ? onOpenKocPost(post.id) : onZoom(post.imageUrls[0]!)}
                className="group relative block w-full overflow-hidden rounded-2xl bg-sage-50"
                title={label}
                aria-label={kocPost ? t('Xem bài: {0}', label) : undefined}
              >
                <img {...thumbnailProps(post.imageUrls[0]!)} alt={label} loading="lazy" decoding="async" className="aspect-[3/4] w-full object-contain transition group-hover:scale-[1.02]" />
                {post.caption && <span className="line-clamp-2 block px-3 py-2 text-left text-xs leading-5 text-ink/75">{post.caption}</span>}
                {post.imageUrls.length > 1 && <span className={`absolute top-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white ${actions ? 'right-12' : 'right-2'}`}>{post.imageUrls.length}{' '}{t('ảnh')}</span>}
                {kocPost && itemCount > 0 && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-bold text-white"><ShoppingBag size={10} aria-hidden="true" />{itemCount}{' '}{t('món')}</span>}
              </button>
              {actions && <PostMenu post={post} actions={actions}/>}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

export function OutfitGrid({ outfits, onZoom, empty = t('Chưa có outfit được chia sẻ.') }: { outfits: SharedOutfit[]; onZoom: (src: string) => void; empty?: string }) {
  if (!outfits.length) return <EmptyState text={empty} />
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {outfits.map(outfit => (
        <button key={outfit.id} type="button" onClick={() => onZoom(outfit.frontImageUrl)} className="group relative overflow-hidden rounded-2xl border border-black/[0.07] bg-sage-50 p-0 transition hover:shadow-md">
          <img {...thumbnailProps(outfit.frontImageUrl)} alt="Outfit" loading="lazy" decoding="async" className="aspect-[3/4] w-full object-contain" />
          {outfit.official && <span className="absolute bottom-2 left-2 rounded-full bg-amber-400/90 px-2 py-0.5 text-[11px] font-bold text-white">{t('★ Chính thức')}</span>}
        </button>
      ))}
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <ImageIcon size={28} className="text-ink/50" />
      <p className="text-sm text-ink/65">{text}</p>
    </div>
  )
}
