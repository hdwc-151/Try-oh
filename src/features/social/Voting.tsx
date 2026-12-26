import { useId, useState } from 'react'
import { Clock, ChevronRight, Trophy, Send, Plus, Sparkles } from 'lucide-react'
import type { SharedOutfit, SocialPerson, SocialPoll, SocialSnapshot } from '../../../server/social/types'
import { AudiencePicker, PollPrivacy, audienceBody, audienceCount, audienceOption, type AudienceValue } from './PollAudience'
import { Avatar } from '../../shared/components/Avatar'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { ModerationMenu } from './ModerationMenu'
import { OutfitPicker } from './OutfitPicker'
import type { Act } from './SocialPage'
import { thumbnailProps } from '../../services/image-url'
import { usernameHandle } from '../../shared/social/username'
import { t } from '../../i18n'
import { pollTitle } from '../../shared/social/poll-title'

const btnBase = 'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition'
const btnPrimary = `${btnBase} bg-[#16171b] text-white hover:bg-black shadow-sm`
const btnGhost = `${btnBase} border border-black/[0.09] bg-white/70 text-ink/70 hover:bg-white hover:text-ink`
const btnSuccess = `${btnBase} border border-sage-300 bg-sage-50 text-sage-800 hover:bg-sage-100`

const inspirationHref = (postId: string) => `/bang-tin?koc=${encodeURIComponent(postId)}`

/**
 * "Lấy cảm hứng từ <KOC>" dưới một phương án (chỉ có khi chủ bộ đồ bật ghi nguồn và bài KOC còn đăng).
 * onOpen: mở chi tiết bài ngay trên trang; không có thì đi tới /bang-tin?koc=<id>.
 */
export function InspirationCredit({ inspiration, onOpen, link = true }: { inspiration: NonNullable<SharedOutfit['inspiration']>; onOpen?: (postId: string) => void; link?: boolean }) {
  const content = <><Sparkles size={11} aria-hidden="true" className="shrink-0" /><span className="truncate">{t('Lấy cảm hứng từ')}{' '}<b className="font-bold">{inspiration.koc.name}</b></span></>
  const className = 'inline-flex max-w-full items-center gap-1 text-xs font-semibold text-sage-700'
  if (!link) return <span className={className}>{content}</span>
  return (
    <a
      href={inspirationHref(inspiration.postId)}
      onClick={onOpen ? (event) => { event.preventDefault(); onOpen(inspiration.postId) } : undefined}
      className={`${className} hover:underline`}
    >
      {content}
    </a>
  )
}

/** Khung tạo bình chọn trong hộp thoại: nội dung cuộn, hàng nút luôn ghim ở đáy. onSearch: xem OutfitPicker. */
export function PollComposer({ data, outfits, act, onDone, onCreateOutfit, onSearch }: { data: SocialSnapshot; outfits: (SharedOutfit & { title?: string })[]; act: Act; onDone: () => void; onCreateOutfit: () => void; onSearch: (query: string) => string[] }) {
  const [selected, setSelected] = useState<string[]>([])
  const [audience, setAudience] = useState<AudienceValue>({ audience: 'friends', excludedIds: [], recipientIds: [] })
  const [hours, setHours] = useState<number | null>(null)
  const [title, setTitle] = useState('')
  const [review, setReview] = useState(false)
  const noteId = useId()
  const pickable = outfits.map((outfit, index) => ({
    id: outfit.id,
    frontImageUrl: outfit.frontImageUrl,
    title: outfit.title || `Outfit ${index + 1}`,
    note: outfit.inspiration && <InspirationCredit inspiration={outfit.inspiration} link={false} />,
  }))
  const count = audienceCount(audience, data.friends)
  const ready = selected.length >= 2 && count !== 0 && (audience.audience !== 'public' || data.friends.length > 0 || Boolean(data.me.creator))
  const duration = hours ?? 24
  const durationLabel = (value: number) => value === 24 ? t('1 ngày') : t('{0} giờ', value)
  const audienceSummary = () => {
    const names = (ids: string[]) => data.friends.filter(friend => ids.includes(friend.id)).map(friend => friend.name).join(', ')
    if (audience.audience === 'friends_except') return t('Bạn bè, trừ {0}', names(audience.excludedIds) || t('không ai'))
    if (audience.audience === 'specific') return names(audience.recipientIds)
    return audienceOption(audience.audience).hint
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-5 sm:px-6">
        {review ? (
          <div className="rounded-2xl bg-ink/[0.04] p-4 text-sm">
            <h3 className="mb-3 font-bold text-ink">{title || t('Mình nên chọn bộ nào?')}</h3>
            <div className="mb-3 flex gap-2">
              {selected.flatMap(id => pickable.find(outfit => outfit.id === id) ?? []).map(outfit => (
                <figure key={outfit.id} className="w-24 min-w-0">
                  <img {...thumbnailProps(outfit.frontImageUrl)} alt="" className="aspect-[3/4] w-full rounded-xl bg-white object-contain" />
                  <figcaption className="mt-1 truncate text-center text-xs font-semibold text-ink/70">{outfit.title}</figcaption>
                </figure>
              ))}
            </div>
            <p className="text-xs text-ink/70">{t('{0} outfit', selected.length)} · {durationLabel(duration)}</p>
            <p className="mt-1 text-xs"><span className="font-semibold text-ink">{audienceOption(audience.audience).label.replace('…', '')}: </span>{audienceSummary()}</p>
          </div>
        ) : (
          <>
            <div data-guide={selected.length < 2 ? 'poll-pick' : undefined}>
              <h3 className="mb-2 text-xs font-semibold text-ink/70">{t('1. Chọn 2–3 outfit')}</h3>
              {outfits.length === 0 ? (
                <button onClick={onCreateOutfit} className={`${btnGhost} w-full justify-center border-dashed py-6`}>
                  <Plus size={14} />{' '}{t('Tạo outfit mới trong Phòng thử')}</button>
              ) : <OutfitPicker outfits={pickable} selected={selected} onChange={setSelected} slots={['1', '2', '3']} onSearch={onSearch} />}
            </div>

            <div>
              <label htmlFor={noteId} className="mb-1.5 block text-xs font-semibold text-ink/70">{t('2. Ghi chú')}</label>
              <input id={noteId} value={title} maxLength={120} placeholder={t('Mình nên chọn bộ nào?')} onChange={e => setTitle(e.target.value)} className="min-h-11 w-full rounded-2xl border border-black/15 bg-white px-3.5 text-base text-ink outline-none placeholder:text-ink/65 focus:ring-2 focus:ring-sage-400 sm:text-sm" />
            </div>

            <div>
              <h3 className="mb-1.5 text-xs font-semibold text-ink/70">{t('3. Thời hạn nhận bình chọn')}{' '}<span className="font-normal">{t('(bỏ trống: 1 ngày)')}</span></h3>
              <div className="flex flex-wrap gap-1.5">
                {[1, 2, 3, 6, 12, 24].map(value => (
                  <button key={value} type="button" aria-pressed={hours === value} onClick={() => setHours(hours === value ? null : value)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${hours === value ? 'border-ink bg-ink text-canvas' : 'border-black/[0.09] bg-white text-ink/70 hover:border-black/20'}`}>
                    {durationLabel(value)}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="mb-1.5 text-xs font-semibold text-ink/70">{t('4. Gửi cho ai')}</h3>
              <AudiencePicker value={audience} onChange={setAudience} friends={data.friends} />
            </div>
          </>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-black/[0.07] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 sm:px-6">
        {review ? (
          <>
            <button className={`${btnGhost} min-h-10`} onClick={() => setReview(false)}>{t('Sửa lại')}</button>
            <button data-guide="poll-submit" onClick={() => void act('poll-create', { outfitIds: selected, title, ...(hours ? { hours } : {}), ...audienceBody(audience) }).then(ok => { if (ok) onDone() })} className={`${btnPrimary} min-h-10 px-5`}>
              <Send size={13} />{' '}{t('Gửi bình chọn')}</button>
          </>
        ) : (
          <>
            {outfits.length > 0 && (
              <button className={`${btnGhost} mr-auto min-h-10`} onClick={onCreateOutfit}><Plus size={13} />{' '}{t('Thêm outfit mới')}</button>
            )}
            <button data-guide="poll-review" disabled={!ready} onClick={() => setReview(true)} className={`${btnPrimary} min-h-10 px-5 disabled:cursor-not-allowed disabled:opacity-40`}>
              {t('Xem lại')}{' '}<ChevronRight size={14} /></button>
          </>
        )}
      </div>
    </>
  )
}

/** canVote=false: tài khoản KOL/KOC không bỏ phiếu. onOpenKocPost: mở bài KOC truyền cảm hứng ngay trên trang. */
export function PollCard({ poll, me, act, onZoom, friends = [], onProfile, canVote = true, onOpenKocPost, onNotice }: { poll: SocialPoll; me: string; act: Act; onZoom: (url: string) => void; friends?: SocialPerson[]; onProfile?: (id: string) => void; canVote?: boolean; onOpenKocPost?: (postId: string) => void; onNotice?: (text: string) => void }) {
  const owner = poll.owner.id === me
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const show = owner || !!poll.myVote || poll.closed
  const total = poll.votes.length
  const maximum = Math.max(0, ...poll.outfits.map(o => poll.votes.filter(v => v.outfitId === o.id).length))
  const remaining = Math.max(0, Math.ceil((poll.expiresAt - Date.now()) / 60000))

  const remainingText = remaining >= 60
    ? t('{0} giờ {1} phút', Math.floor(remaining / 60), remaining % 60)
    : t('{0} phút', remaining)
  const status = poll.closed
    ? t('Đã kết thúc')
    : owner || !canVote
      ? t('Đang bình chọn')
      : poll.myVote
        ? t('Đã bình chọn')
        : t('Chờ bạn chọn')

  return (
    <article id={`poll-${poll.id}`} className="social-poll mb-6 overflow-hidden rounded-[26px] border border-black/[0.07] bg-white/85 shadow-[0_14px_36px_rgba(40,54,47,0.06)] backdrop-blur-sm">
      <header className="flex items-center gap-3 border-b border-black/[0.055] px-5 py-4 sm:px-6">
        <button type="button" disabled={!onProfile} onClick={() => onProfile?.(poll.owner.id)} className="shrink-0 rounded-full disabled:cursor-default" aria-label={t('Xem trang cá nhân {0}', poll.owner.name)}>
          <Avatar name={poll.owner.name} src={poll.owner.avatar} className="size-11 text-xs" />
        </button>
        <div className="min-w-0 flex-1">
          {onProfile
            ? <button type="button" onClick={() => onProfile(poll.owner.id)} className="block max-w-full truncate text-left text-sm font-bold text-ink hover:underline">{poll.owner.name}</button>
            : <p className="truncate text-sm font-bold text-ink">{poll.owner.name}</p>}
          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink/65">
            {/* L18: trạng thái "Đã kết thúc" đã có ở nhãn bên phải; ở đây chỉ còn thời gian và số phiếu. */}
            {!poll.closed && <><Clock size={11} />{t('Còn {0}', remainingText)}<span aria-hidden="true">·</span></>}
            {total}{' '}{t('phiếu')}</p>
        </div>
        <span className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-bold ${
          poll.closed ? 'bg-black/[0.055] text-ink/70' : poll.myVote ? 'bg-sage-100 text-sage-700' : owner ? 'bg-amber-50 text-amber-700' : 'bg-blue-50 text-blue-600'
        }`}>
          {status}
        </span>
        {!owner && <ModerationMenu ownerId={poll.owner.id} ownerName={poll.owner.name} me={me} subject={{ kind: 'poll', id: poll.id }} act={act} onNotice={onNotice} className="-mr-2 shrink-0"/>}
      </header>

      <div className="px-5 pb-6 pt-5 sm:px-6">
        <h2 className="mb-4 font-display text-lg font-bold leading-snug text-ink sm:text-xl">{pollTitle(poll.title)}</h2>

        <div className="social-vote-strip">
          {poll.outfits.map((o, i) => {
          const voters = poll.votes.filter(v => v.outfitId === o.id)
          const percent = total ? Math.round(voters.length / total * 100) : 0
          const isWinner = poll.winnerId === o.id
          const isSelected = poll.myVote === o.id

            return (
              <section key={o.id} className={`social-vote-option min-w-0 rounded-[20px] border p-3 transition ${isSelected ? 'border-sage-500 bg-sage-50/60 ring-2 ring-sage-200/60' : 'border-black/[0.07] bg-[#fafaf7]'}`}>
              <div className="social-image-pair mb-3 rounded-xl overflow-hidden">
                <button className="flex-1 border-0 bg-transparent p-0" onClick={() => onZoom(o.frontImageUrl)}>
                  <img {...thumbnailProps(o.frontImageUrl)} alt={t('Outfit {0} mặt trước', i + 1)} loading="lazy" decoding="async" className="h-52 w-full object-contain bg-[#f1f0eb] rounded-xl hover:opacity-90 transition" />
                </button>
                {o.backImageUrl && (
                  <button className="flex-1 border-0 bg-transparent p-0" onClick={() => onZoom(o.backImageUrl!)}>
                    <img src={o.backImageUrl} alt={t('Outfit {0} mặt sau', i + 1)} loading="lazy" decoding="async" className="h-52 w-full object-contain bg-[#f1f0eb] rounded-xl hover:opacity-90 transition" />
                  </button>
                )}
              </div>

              <div className="mb-2 flex items-center gap-2">
                <h3 className="text-sm font-bold text-ink">{t('Phương án')}{' '}{i + 1}</h3>
                {isWinner && <span className="flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700"><Trophy size={9} />{' '}{t('Chính thức')}</span>}
              </div>
              {o.inspiration && <p className="-mt-1 mb-2 min-w-0"><InspirationCredit inspiration={o.inspiration} onOpen={onOpenKocPost} /></p>}

              {canVote && !owner && !poll.closed && (
                <button
                  aria-pressed={isSelected}
                  onClick={() => void act('vote', { id: poll.id, outfitId: o.id })}
                  className={isSelected ? btnSuccess : btnGhost}
                >
                  {isSelected ? t('✓ Đang chọn') : t('Chọn bộ này')}
                </button>
              )}

              {show && (
                <div className="mt-3">
                  <div className="mb-1 flex items-center justify-between text-xs font-semibold text-ink/70">
                    <span>{percent}%</span>
                    <span>{voters.length}{' '}{t('phiếu')}</span>
                  </div>
                  <progress value={voters.length} max={Math.max(total, 1)} aria-label={t('Kết quả phương án {0}', i + 1)} className="w-full accent-sage-600 h-1.5 rounded-full" />
                  <div className="mt-2 flex flex-wrap gap-1">
                    {voters.map(v => (
                      <span key={v.user.id} title={usernameHandle(v.user.username) ?? v.user.name} className="flex items-center gap-1 rounded-full border border-black/[0.06] bg-white px-2 py-0.5 text-[11px] text-ink/70">
                        <Avatar name={v.user.name} src={v.user.avatar} className="size-4 text-[6px]" /> {v.user.name}
                      </span>
                    ))}
                  </div>
                  {owner && poll.closed && maximum > 0 && voters.length === maximum && (
                    <button className={`mt-2 ${btnSuccess}`} onClick={() => void act('poll-winner', { id: poll.id, outfitId: o.id })}>
                      <Trophy size={11} />{' '}{t('Lưu làm outfit chính thức')}</button>
                  )}
                </div>
              )}
              </section>
            )
          })}
        </div>

        {!show && canVote && (
          <p className="mt-3 text-center text-xs text-ink/65">{t('Chọn một bộ để xem kết quả. Bạn có thể đổi lựa chọn trước khi hết hạn.')}</p>
        )}

        <footer className="mt-5 flex flex-col gap-2 border-t border-black/[0.055] pt-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
          <PollPrivacy key={`${poll.id}-${poll.audience}-${poll.recipients.length}`} poll={poll} owner={owner} friends={friends} act={act} editable={canVote} />

          {owner && (
            <details className="text-xs sm:text-right">
              <summary className="cursor-pointer list-none font-semibold text-ink/65 transition hover:text-ink">{t('Quản lý')}</summary>
              <div className="mt-2 flex flex-wrap gap-2 sm:justify-end">
                {!poll.closed && (
                  <button onClick={() => void act('poll-close', { id: poll.id })} className={btnGhost}>{t('Đóng bình chọn')}</button>
                )}
                <button className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100" onClick={() => setConfirmDelete(true)}>{t('Xoá bình chọn')}</button>
              </div>
            </details>
          )}
          <ConfirmDialog
            open={confirmDelete}
            title={t('Xoá bình chọn')}
            description={t('Bình chọn và các lượt chọn sẽ bị xoá vĩnh viễn, không khôi phục được.')}
            isBusy={deleting}
            onCancel={() => setConfirmDelete(false)}
            onConfirm={async () => {
              setDeleting(true)
              await act('poll-delete', { id: poll.id })
              setDeleting(false)
              setConfirmDelete(false)
            }}
          />
        </footer>
      </div>
    </article>
  )
}
