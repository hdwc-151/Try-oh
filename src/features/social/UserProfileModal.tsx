import { useCallback, useEffect, useState } from 'react'
import { featureEnabled } from '../../lib/features'
import { BadgeCheck, Check, Loader2, Lock, UserMinus, UserPlus, X } from 'lucide-react'
import type { SocialProfileView, SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { Avatar } from '../../shared/components/Avatar'
import { OutfitGrid, ProfileFeed } from './ProfileFeed'
import type { Act } from './SocialPage'
import { usernameHandle } from '../../shared/social/username'
import { ModerationMenu } from './ModerationMenu'
import { t } from '../../i18n'
import { FriendRequestButton } from './FriendRequestButton'

const pill = 'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-50'
const primary = `${pill} bg-[#16171b] text-white hover:bg-black`
const outline = `${pill} border border-black/[0.12] bg-white text-ink hover:border-black/30`

/** Trang cá nhân của người khác (bạn bè, người lạ hoặc KOL/KOC), theo quyền xem chủ hồ sơ đã đặt.
 * koc: người xem là KOL/KOC, không theo dõi, kết bạn hay chấp nhận lời mời (vẫn từ chối, bỏ theo dõi được). */
export function UserProfileModal({ id, data, act, onClose, onZoom, onOpenKocPost, inviteCode, koc = false }: {
  id: string
  data: SocialSnapshot
  act: Act
  onClose: () => void
  onZoom: (src: string) => void
  /** Mở chi tiết bài KOC (hộp thoại nằm trên hồ sơ). */
  onOpenKocPost?: (id: string) => void
  inviteCode?: string
  koc?: boolean
}) {
  const [view, setView] = useState<SocialProfileView | null>(null)
  const [error, setError] = useState('')
  const [tab, setTab] = useState<'posts' | 'outfits'>('posts')
  const [requestSent, setRequestSent] = useState(false)
  const [showUnfriendConfirm, setShowUnfriendConfirm] = useState(false)
  const [showUnfollowConfirm, setShowUnfollowConfirm] = useState(false)

  const load = useCallback(async () => {
    try {
      setView(await socialApi.profile(id))
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Hồ sơ không khả dụng.'))
    }
  }, [id])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => { if (!document.hidden) void load() }, 30_000)
    return () => window.clearInterval(timer)
  }, [load])

  useEffect(() => {
    if (view) {
      if (view.person.creator || (view.outfits.length === 0 && view.posts.length > 0)) {
        setTab('posts')
      } else if (view.outfits.length > 0 && view.posts.length === 0) {
        setTab('outfits')
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- chọn tab khi mở hồ sơ, không đổi tab mỗi lần làm mới
  }, [view?.person.id, view?.person.creator])

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  const run = async (action: string, body: Record<string, unknown>) => {
    if (await act(action, body)) await load()
  }

  const self = id === data.me.id
  const incoming = data.incoming.find(request => request.from.id === id)
  const outgoing = data.outgoing.find(request => request.to.id === id)
  const friend = view?.friend ?? data.friends.some(person => person.id === id)
  const creator = Boolean(view?.person.creator)
  const postCount = view ? view.posts.length + view.polls.length : 0
  // Số người theo dõi và đang theo dõi chỉ có khi xem hồ sơ của chính mình.
  const stats: [string, string | number][] = view ? [
    [t('Bài đăng'), (view.locked && !creator) ? '–' : postCount],
    ...(featureEnabled('follow') && view.followerCount !== undefined ? [['Followers', view.followerCount] as [string, number]] : []),
    ...(featureEnabled('follow') && view.followingCount !== undefined ? [['Following', view.followingCount] as [string, number]] : []),
  ] : []

  return (
    <div className="social-overlay fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={view ? t('Trang cá nhân {0}', view.person.name) : t('Trang cá nhân')}
        className="relative max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-t-[28px] bg-white p-5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px] sm:p-7"
        onClick={event => event.stopPropagation()}
      >
        <button autoFocus onClick={onClose} className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-black/[0.06] text-ink/60 transition hover:bg-black/10" aria-label={t('Đóng')}><X size={15} /></button>

        {!view ? (
          <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center text-sm text-ink/65" role="status">
            {error ? <><Lock size={26} className="text-ink/50" />{error}</> : <><Loader2 size={24} className="animate-spin" />{t('Đang tải trang cá nhân…')}</>}
          </div>
        ) : (
          <>
            <header className="flex items-center gap-4 pr-8 sm:gap-6">
              <Avatar name={view.person.name} src={view.person.avatar} className="size-20 text-xl sm:size-24" />
              <dl className={`grid flex-1 text-center ${stats.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                {stats.map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="text-xs text-ink/65">{label}</dt>
                    <dd className="font-display text-lg font-extrabold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </header>
            <div className="mt-3">
              <h2 className="flex items-center gap-1.5 text-lg font-bold text-ink">
                {view.person.name}
                {creator && <BadgeCheck size={18} className="text-violet-500" aria-label="KOL/KOC" />}
              </h2>
              {usernameHandle(view.person.username) && <p className="text-xs text-ink/65">{usernameHandle(view.person.username)}</p>}
            </div>

            {!self && (
              <div className="mt-4 flex flex-wrap gap-2">
                {/* KOL/KOC không theo dõi mới, nhưng vẫn bỏ theo dõi được. */}
                {featureEnabled('follow') && creator && (!koc || view.following) && (view.following
                  ? <button
                      className={outline}
                      onClick={() => setShowUnfollowConfirm(true)}
                    >{t('Đang theo dõi')}</button>
                  : <button className={primary} onClick={() => void run('follow', { targetId: id })}>{t('Theo dõi')}</button>)}
                {friend
                  ? <>
                      <span className={`${pill} bg-sage-50 text-sage-800`}><Check size={13} />{' '}{t('Bạn bè')}</span>
                      <button
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                        onClick={() => setShowUnfriendConfirm(true)}
                      >{t('Huỷ kết bạn')}</button>
                    </>
                  : incoming
                    ? <>
                        {!koc && !view.person.koc && <FriendRequestButton align="left" className={primary} confirmLabel={t('Chấp nhận')} onConfirm={sharePast15d => void run('request-response', { id: incoming.id, decision: 'accept', sharePast15d })}><Check size={13} />{' '}{t('Chấp nhận')}</FriendRequestButton>}
                        <button className={outline} onClick={() => void run('request-response', { id: incoming.id, decision: 'decline' })}>{t('Từ chối')}</button>
                      </>
                    : (outgoing || requestSent)
                      ? <span className={`${pill} border border-black/[0.08] bg-sand-100/90 text-ink/75 font-semibold cursor-default select-none`}><Check size={13} className="text-sage-700" />{' '}{t('Đã gửi kết bạn')}</span>
                      : (koc || view.person.koc) ? null : <FriendRequestButton align="left" className={creator ? outline : primary} confirmLabel={t('Gửi lời mời')} onConfirm={sharePast15d => { setRequestSent(true); void run('request', { targetId: id, sharePast15d, ...(inviteCode ? { inviteCode } : {}) }) }}><UserPlus size={13} />{' '}{t('Kết bạn')}</FriendRequestButton>}
                <ModerationMenu ownerId={id} ownerName={view.person.name} me={data.me.id} subject={{ kind: 'profile' }} act={act} onBlocked={onClose}/>
              </div>
            )}

            {view.locked && !creator ? (
              <div className="mt-6 flex flex-col items-center gap-2 rounded-2xl border border-black/[0.07] bg-black/[0.02] px-6 py-10 text-center">
                <Lock size={26} className="text-ink/50" />
                <p className="font-bold text-ink">{t('Trang cá nhân này đã được giới hạn')}</p>
                <p className="text-xs text-ink/65">{koc ? t('Người này giới hạn ai được xem trang cá nhân.') : t('Kết bạn với {0} để xem bài đăng và outfit.', view.person.name)}</p>
              </div>
            ) : (
              <>
                <nav className="mt-6 grid grid-cols-2 border-b border-black/[0.08]" aria-label={t('Nội dung trang cá nhân')}>
                  {([['posts', t('Bài đăng')], ['outfits', t('Các bộ phối đồ')]] as const).map(([key, label]) => (
                    <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)} className={`-mb-px border-b-2 py-2.5 text-sm font-bold transition ${tab === key ? 'border-ink text-ink' : 'border-transparent text-ink/65 hover:text-ink/70'}`}>{label}</button>
                  ))}
                </nav>
                <div className="mt-4">
                  {tab === 'posts'
                    ? <ProfileFeed polls={view.polls} posts={view.posts} onZoom={onZoom} onOpenKocPost={onOpenKocPost} actions={{ me: data.me.id, act: async (action, body) => { const ok = await act(action, body); if (ok) await load(); return ok }, onBlocked: onClose }} />
                    : <OutfitGrid outfits={view.outfits} onZoom={onZoom} />}
                </div>
              </>
            )}
          </>
        )}
      </section>

      {showUnfriendConfirm && view && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setShowUnfriendConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Xác nhận huỷ kết bạn')}
            className="w-full max-w-sm rounded-[24px] border border-black/[0.08] bg-white p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 grid size-12 place-items-center rounded-full bg-red-50 text-red-600">
              <UserMinus size={22} />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">{t('Huỷ kết bạn')}</h3>
            <p className="mt-2 text-xs leading-5 text-ink/70">{t('Bạn có chắc chắn muốn huỷ kết bạn với')}{' '}
              <strong className="font-semibold text-ink">{view.person.name}</strong>{' '}{t('không?')}</p>
            <div className="mt-6 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowUnfriendConfirm(false)}
                className="flex-1 rounded-full border border-black/10 bg-white py-2.5 text-xs font-bold text-ink/70 transition hover:bg-black/5"
              >{t('Giữ lại')}</button>
              <button
                type="button"
                onClick={() => {
                  setShowUnfriendConfirm(false)
                  setRequestSent(false)
                  void run('unfriend', { targetId: id })
                }}
                className="flex-1 rounded-full bg-red-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 active:scale-95"
              >{t('Xác nhận huỷ')}</button>
            </div>
          </div>
        </div>
      )}

      {showUnfollowConfirm && view && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setShowUnfollowConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={t('Xác nhận bỏ theo dõi')}
            className="w-full max-w-sm rounded-[24px] border border-black/[0.08] bg-white p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 grid size-12 place-items-center rounded-full bg-amber-50 text-amber-700">
              <UserMinus size={22} />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">{t('Bỏ theo dõi')}</h3>
            <p className="mt-2 text-xs leading-5 text-ink/70">{t('Bạn có chắc chắn muốn bỏ theo dõi')}{' '}
              <strong className="font-semibold text-ink">{view.person.name}</strong>{' '}{t('không?')}</p>
            <div className="mt-6 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowUnfollowConfirm(false)}
                className="flex-1 rounded-full border border-black/10 bg-white py-2.5 text-xs font-bold text-ink/70 transition hover:bg-black/5"
              >{t('Giữ lại')}</button>
              <button
                type="button"
                onClick={() => {
                  setShowUnfollowConfirm(false)
                  void run('unfollow', { targetId: id })
                }}
                className="flex-1 rounded-full bg-ink py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-black active:scale-95"
              >{t('Bỏ theo dõi')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
