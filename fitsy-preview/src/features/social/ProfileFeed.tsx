import { BarChart3, ImageIcon } from 'lucide-react'
import type { SharedOutfit, SocialPoll, SocialPost } from '../../../server/social/types'
import { thumbnailProps } from '../../services/image-url'
import { audienceOption } from './PollAudience'

const remaining = (poll: SocialPoll, now: number) => {
  if (poll.closed || poll.expiresAt <= now) return 'Đã kết thúc'
  const minutes = Math.max(1, Math.ceil((poll.expiresAt - now) / 60000))
  return minutes >= 60 ? `Còn ${Math.floor(minutes / 60)} giờ ${minutes % 60} phút` : `Còn ${minutes} phút`
}

/** Thẻ bình chọn rút gọn trên trang cá nhân; bấm để mở bình chọn đầy đủ trên Bảng tin. */
export function PollSummary({ poll, now = Date.now() }: { poll: SocialPoll; now?: number }) {
  return (
    <a href={`/bang-tin?poll=${encodeURIComponent(poll.id)}`} className="block rounded-[20px] border border-black/[0.07] bg-white p-4 transition hover:-translate-y-0.5 hover:shadow-md">
      <p className="flex items-center gap-1.5 text-[11px] text-ink/45">
        <BarChart3 size={12} className="text-sage-700" />
        <span className="font-bold text-sage-700">Bình chọn</span>
        <span aria-hidden="true">·</span> {remaining(poll, now)}
        {poll.audience && <><span aria-hidden="true">·</span> {audienceOption(poll.audience).label.replace('…', '')}</>}
      </p>
      <h3 className="mt-1.5 font-bold text-ink">{poll.title}</h3>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {poll.outfits.slice(0, 3).map((outfit, index) => (
          <img key={outfit.id} {...thumbnailProps(outfit.frontImageUrl)} alt={`Phương án ${index + 1}`} loading="lazy" decoding="async" className="aspect-[3/4] w-full rounded-xl bg-[#f1f0eb] object-cover" />
        ))}
      </div>
      <p className="mt-2.5 text-xs text-ink/45">{poll.votes.length} người đã bình chọn</p>
    </a>
  )
}

export function ProfileFeed({ polls, posts, onZoom, empty = 'Chưa có bài đăng nào.' }: { polls: SocialPoll[]; posts: SocialPost[]; onZoom: (src: string) => void; empty?: string }) {
  const imagePosts = posts.filter(post => post.imageUrls.length > 0)
  if (!polls.length && !imagePosts.length) return <EmptyState text={empty} />
  return (
    <div className="space-y-4">
      {polls.length > 0 && <div className="grid gap-3 sm:grid-cols-2">{[...polls].sort((a, b) => b.createdAt - a.createdAt).map(poll => <PollSummary key={poll.id} poll={poll} />)}</div>}
      {imagePosts.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {imagePosts.map(post => (
            <button key={post.id} type="button" onClick={() => onZoom(post.imageUrls[0]!)} className="group relative overflow-hidden rounded-2xl bg-sage-50" title={post.caption || 'Bài đăng'}>
              <img {...thumbnailProps(post.imageUrls[0]!)} alt={post.caption || 'Bài đăng'} loading="lazy" decoding="async" className="aspect-[3/4] w-full object-cover transition group-hover:scale-[1.02]" />
              {post.imageUrls.length > 1 && <span className="absolute right-2 top-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-bold text-white">{post.imageUrls.length} ảnh</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function OutfitGrid({ outfits, onZoom, empty = 'Chưa có outfit được chia sẻ.' }: { outfits: SharedOutfit[]; onZoom: (src: string) => void; empty?: string }) {
  if (!outfits.length) return <EmptyState text={empty} />
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {outfits.map(outfit => (
        <button key={outfit.id} type="button" onClick={() => onZoom(outfit.frontImageUrl)} className="group relative overflow-hidden rounded-2xl border border-black/[0.07] bg-sage-50 p-0 transition hover:shadow-md">
          <img {...thumbnailProps(outfit.frontImageUrl)} alt="Outfit" loading="lazy" decoding="async" className="aspect-[3/4] w-full object-contain" />
          {outfit.official && <span className="absolute bottom-2 left-2 rounded-full bg-amber-400/90 px-2 py-0.5 text-[9px] font-bold text-white">★ Chính thức</span>}
        </button>
      ))}
    </div>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center">
      <ImageIcon size={28} className="text-ink/20" />
      <p className="text-sm text-ink/40">{text}</p>
    </div>
  )
}
