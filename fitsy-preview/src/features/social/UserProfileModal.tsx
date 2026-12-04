import { useCallback, useEffect, useState } from 'react'
import { BadgeCheck, Check, Loader2, Lock, UserMinus, UserPlus, X } from 'lucide-react'
import type { SocialProfileView, SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { Avatar } from '../../shared/components/Avatar'
import { OutfitGrid, ProfileFeed } from './ProfileFeed'
import type { Act } from './SocialPage'

const pill = 'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-50'
const primary = `${pill} bg-[#16171b] text-white hover:bg-black`
const outline = `${pill} border border-black/[0.12] bg-white text-ink hover:border-black/30`

/** Trang cá nhân của người khác (bạn bè, người lạ hoặc KOL/KOC), theo quyền xem chủ hồ sơ đã đặt. */
export function UserProfileModal({ id, data, act, onClose, onZoom, inviteCode }: {
  id: string
  data: SocialSnapshot
  act: Act
  onClose: () => void
  onZoom: (src: string) => void
  inviteCode?: string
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
      setError(cause instanceof Error ? cause.message : 'Hồ sơ không khả dụng.')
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

  return (
    <div className="social-overlay fixed inset-0 z-[90] flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <section
        role="dialog"
        aria-modal="true"
        aria-label={view ? `Trang cá nhân ${view.person.name}` : 'Trang cá nhân'}
        className="relative max-h-[92dvh] w-full max-w-2xl overflow-auto rounded-t-[28px] bg-white p-5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px] sm:p-7"
        onClick={event => event.stopPropagation()}
      >
        <button autoFocus onClick={onClose} className="absolute right-4 top-4 grid size-8 place-items-center rounded-full bg-black/[0.06] text-ink/50 transition hover:bg-black/10" aria-label="Đóng"><X size={15} /></button>

        {!view ? (
          <div className="flex min-h-56 flex-col items-center justify-center gap-3 text-center text-sm text-ink/45" role="status">
            {error ? <><Lock size={26} className="text-ink/25" />{error}</> : <><Loader2 size={24} className="animate-spin" />Đang tải trang cá nhân…</>}
          </div>
        ) : (
          <>
            <header className="flex items-center gap-4 pr-8 sm:gap-6">
              <Avatar name={view.person.name} src={view.person.avatar} className="size-20 text-xl sm:size-24" />
              <dl className="grid flex-1 grid-cols-3 text-center">
                {[
                  ['Bài đăng', (view.locked && !creator) ? '–' : postCount],
                  ['Followers', view.followerCount],
                  ['Following', (view.locked && !creator) ? '–' : view.followingCount],
                ].map(([label, value]) => (
                  <div key={label} className="flex flex-col-reverse">
                    <dt className="text-[11px] text-ink/45">{label}</dt>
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
              <p className="text-xs text-ink/45">@{view.person.username}</p>
            </div>

            {!self && (
              <div className="mt-4 flex flex-wrap gap-2">
                {creator && (view.following
                  ? <button
                      className={outline}
                      onClick={() => setShowUnfollowConfirm(true)}
                    >
                      Đang theo dõi
                    </button>
                  : <button className={primary} onClick={() => void run('follow', { targetId: id })}>Theo dõi</button>)}
                {friend
                  ? <>
                      <span className={`${pill} bg-sage-50 text-sage-800`}><Check size={13} /> Bạn bè</span>
                      <button
                        className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                        onClick={() => setShowUnfriendConfirm(true)}
                      >
                        Huỷ kết bạn
                      </button>
                    </>
                  : incoming
                    ? <>
                        <button className={primary} onClick={() => void run('request-response', { id: incoming.id, decision: 'accept' })}><Check size={13} /> Chấp nhận</button>
                        <button className={outline} onClick={() => void run('request-response', { id: incoming.id, decision: 'decline' })}>Từ chối</button>
                      </>
                    : (outgoing || requestSent)
                      ? <span className={`${pill} border border-black/[0.08] bg-sand-100/90 text-ink/75 font-semibold cursor-default select-none`}><Check size={13} className="text-sage-700" /> Đã gửi kết bạn</span>
                      : <button className={creator ? outline : primary} onClick={() => { setRequestSent(true); void run('request', { targetId: id, ...(inviteCode ? { inviteCode } : {}) }) }}><UserPlus size={13} /> Kết bạn</button>}
              </div>
            )}

            {view.locked && !creator ? (
              <div className="mt-6 flex flex-col items-center gap-2 rounded-2xl border border-black/[0.07] bg-black/[0.02] px-6 py-10 text-center">
                <Lock size={26} className="text-ink/30" />
                <p className="font-bold text-ink">Trang cá nhân này đã được giới hạn</p>
                <p className="text-xs text-ink/45">Kết bạn với {view.person.name} để xem bài đăng và outfit.</p>
              </div>
            ) : (
              <>
                <nav className="mt-6 grid grid-cols-2 border-b border-black/[0.08]" aria-label="Nội dung trang cá nhân">
                  {([['posts', 'Bài đăng'], ['outfits', 'Outfits']] as const).map(([key, label]) => (
                    <button key={key} aria-pressed={tab === key} onClick={() => setTab(key)} className={`-mb-px border-b-2 py-2.5 text-sm font-bold transition ${tab === key ? 'border-ink text-ink' : 'border-transparent text-ink/40 hover:text-ink/70'}`}>{label}</button>
                  ))}
                </nav>
                <div className="mt-4">
                  {tab === 'posts'
                    ? <ProfileFeed polls={view.polls} posts={view.posts} onZoom={onZoom} />
                    : <OutfitGrid outfits={view.outfits} onZoom={onZoom} />}
                </div>
              </>
            )}
          </>
        )}
      </section>

      {/* Modal xác nhận huỷ kết bạn */}
      {showUnfriendConfirm && view && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setShowUnfriendConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận huỷ kết bạn"
            className="w-full max-w-sm rounded-[24px] border border-black/[0.08] bg-white p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 grid size-12 place-items-center rounded-full bg-red-50 text-red-600">
              <UserMinus size={22} />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">Huỷ kết bạn</h3>
            <p className="mt-2 text-xs leading-5 text-ink/60">
              Bạn có chắc chắn muốn huỷ kết bạn với{' '}
              <strong className="font-semibold text-ink">{view.person.name}</strong> không?
            </p>
            <div className="mt-6 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowUnfriendConfirm(false)}
                className="flex-1 rounded-full border border-black/10 bg-white py-2.5 text-xs font-bold text-ink/70 transition hover:bg-black/5"
              >
                Giữ lại
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnfriendConfirm(false)
                  setRequestSent(false)
                  void run('unfriend', { targetId: id })
                }}
                className="flex-1 rounded-full bg-red-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 active:scale-95"
              >
                Xác nhận huỷ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận bỏ theo dõi */}
      {showUnfollowConfirm && view && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setShowUnfollowConfirm(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Xác nhận bỏ theo dõi"
            className="w-full max-w-sm rounded-[24px] border border-black/[0.08] bg-white p-6 shadow-2xl text-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3.5 grid size-12 place-items-center rounded-full bg-amber-50 text-amber-700">
              <UserMinus size={22} />
            </div>
            <h3 className="font-display text-lg font-bold text-ink">Bỏ theo dõi</h3>
            <p className="mt-2 text-xs leading-5 text-ink/60">
              Bạn có chắc chắn muốn bỏ theo dõi{' '}
              <strong className="font-semibold text-ink">{view.person.name}</strong> không?
            </p>
            <div className="mt-6 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setShowUnfollowConfirm(false)}
                className="flex-1 rounded-full border border-black/10 bg-white py-2.5 text-xs font-bold text-ink/70 transition hover:bg-black/5"
              >
                Giữ lại
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowUnfollowConfirm(false)
                  void run('unfollow', { targetId: id })
                }}
                className="flex-1 rounded-full bg-ink py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-black active:scale-95"
              >
                Bỏ theo dõi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
