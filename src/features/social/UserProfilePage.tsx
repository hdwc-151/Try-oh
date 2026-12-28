import {
  ArrowLeft,
  BadgeCheck,
  Check,
  Images,
  Loader2,
  Lock,
  UserMinus,
  UserPlus,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { featureEnabled } from '../../lib/features'
import type { KocFeedPost } from '../../../server/koc/types'
import type { SocialProfileView, SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { Avatar } from '../../shared/components/Avatar'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { KocPostDetailDialog } from './KocPostDetailDialog'
import { OutfitGrid, ProfileFeed } from './ProfileFeed'
import { usernameHandle } from '../../shared/social/username'
import { ModerationMenu } from './ModerationMenu'
import { t } from '../../i18n'
import { FriendRequestButton } from './FriendRequestButton'

const pill = 'inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition disabled:opacity-50'
const primary = `${pill} bg-[#16171b] text-white hover:bg-black`
const outline = `${pill} border border-black/[0.12] bg-white text-ink hover:border-black/30`

/**
 * koc: người xem là KOL/KOC, không theo dõi, kết bạn hay chấp nhận lời mời (vẫn từ chối, bỏ theo dõi được).
 * onRemix: "Phối lại" từ chi tiết một bài KOC trên hồ sơ (App đưa món vào phòng thử).
 */
export function UserProfilePage({
  id,
  onBack,
  onRemix,
  koc = false,
}: {
  id: string
  onBack: () => void
  onRemix?: (post: KocFeedPost) => void
  koc?: boolean
}) {
  const targetId = id || (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('id') ?? '' : '')
  const [view, setView] = useState<SocialProfileView | null>(null)
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState<'posts' | 'outfits'>('posts')
  const [zoom, setZoom] = useState<string | null>(null)
  const [kocPostId, setKocPostId] = useState<string | null>(null)
  const [showUnfriendConfirm, setShowUnfriendConfirm] = useState(false)
  const [showUnfollowConfirm, setShowUnfollowConfirm] = useState(false)
  const [requestSent, setRequestSent] = useState(false)

  useEffect(() => {
    setRequestSent(false)
    setShowUnfriendConfirm(false)
    setShowUnfollowConfirm(false)
  }, [targetId])

  const [actionError, setActionError] = useState('')
  // Chỉ nhận phản hồi của hồ sơ đang mở: đổi người xem giữa chừng thì bỏ kết quả cũ.
  const currentTarget = useRef(targetId)
  currentTarget.current = targetId

  const loadProfile = useCallback(async () => {
    if (!targetId) {
      setError(t('Không tìm thấy tài khoản.'))
      return
    }
    try {
      const profile = await socialApi.profile(targetId)
      if (currentTarget.current !== targetId) return
      setView(profile)
      setError('')
    } catch (reason) {
      if (currentTarget.current !== targetId) return
      setError(reason instanceof Error ? reason.message : t('Hồ sơ không khả dụng.'))
    }
  }, [targetId])

  useEffect(() => {
    setView(null)
    setError('')
    setActionError('')
    void loadProfile()
    // Snapshot (nặng) chỉ cần cho nút quan hệ: tải một lần, các thao tác tự trả snapshot mới.
    void socialApi.snapshot().then(setSnapshot, () => undefined)
    // Hồ sơ làm mới thưa (2 phút) và khi quay lại tab, không tải snapshot định kỳ.
    const timer = window.setInterval(() => { if (!document.hidden) void loadProfile() }, 120_000)
    const onVisible = () => { if (!document.hidden) void loadProfile() }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [loadProfile])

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

  const act = async (action: string, body: Record<string, unknown>) => {
    if (busy) return false
    setBusy(true)
    setActionError('')
    try {
      setSnapshot(await socialApi.act(action, body))
      await loadProfile()
      return true
    } catch (reason) {
      // Báo lỗi thay vì im lặng; nút "Kết bạn" trở lại trạng thái chưa gửi.
      if (action === 'request') setRequestSent(false)
      setActionError(reason instanceof Error ? reason.message : t('Không thực hiện được. Bạn thử lại nhé.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  const self = snapshot ? targetId === snapshot.me.id : false
  const incoming = snapshot?.incoming.find(r => r.from.id === targetId)
  const outgoing = snapshot?.outgoing.find(r => r.to.id === targetId)
  const friend = view?.friend ?? snapshot?.friends.some(p => p.id === targetId) ?? false
  const creator = Boolean(view?.person.creator)
  const postCount = view ? view.posts.length + view.polls.length : 0
  const isRequested = Boolean(outgoing) || requestSent

  return (
    <main className="mx-auto w-full max-w-[1180px] px-3 py-4 sm:px-6 sm:py-6 lg:px-8">
      <button
        type="button"
        onClick={onBack}
        className="mb-5 inline-flex items-center gap-2 rounded-full border border-black/[0.08] bg-white/80 px-3.5 py-2 text-xs font-bold text-ink/70 shadow-xs backdrop-blur-sm transition hover:bg-white hover:text-ink active:scale-95"
      >
        <ArrowLeft size={14} />{t('Quay lại')}</button>

      {!view ? (
        <div className="flex min-h-72 flex-col items-center justify-center gap-3 text-center text-sm text-ink/65" role="status">
          {error
            ? <><Lock size={30} className="text-ink/50" /><p className="mt-1 font-semibold text-ink">{error}</p></>
            : <><Loader2 size={26} className="animate-spin" /><p>{t('Đang tải hồ sơ…')}</p></>}
        </div>
      ) : (
        <fieldset disabled={busy} className="block">
          <section className="overflow-hidden rounded-[28px] border border-black/[0.07] bg-panel/95 shadow-[0_16px_42px_rgba(23,33,29,0.055)] backdrop-blur-md">
            <div className="relative h-24 w-full overflow-hidden bg-gradient-to-r from-[#17221c] via-[#24352a] to-[#1a261e] sm:h-28">
              <div className="absolute inset-0 bg-[radial-gradient(#ffffff_1px,transparent_1px)] [background-size:24px_24px] opacity-15" />
              <div className="pointer-events-none absolute -right-12 -top-16 size-80 rounded-full bg-emerald-400/15 blur-3xl" />
            </div>

            <div className="px-5 pb-6 pt-5 sm:px-8 sm:pb-7">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <div className="size-20 shrink-0 overflow-hidden rounded-full border-2 border-black/[0.08] bg-sand-100 shadow-sm sm:size-24">
                    <Avatar
                      name={view.person.name}
                      src={view.person.avatar}
                      className="size-full text-2xl font-extrabold"
                      imageClassName="object-cover size-full"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h1 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
                        {view.person.name}
                      </h1>
                      {creator && <BadgeCheck size={20} className="text-violet-500" aria-label="KOL/KOC" />}
                    </div>
                    {usernameHandle(view.person.username) && (
                      <p className="mt-0.5 text-xs font-semibold text-sage-800 dark:text-sage-300">
                        {usernameHandle(view.person.username)}
                      </p>
                    )}

                    <div className="mt-3 flex flex-wrap items-center gap-5">
                      {/* Số người theo dõi chỉ có khi xem hồ sơ của chính mình. */}
                      {featureEnabled('follow') && view.followerCount !== undefined && (
                        <div className="inline-flex items-baseline gap-1.5">
                          <strong className="font-display text-base font-extrabold text-ink sm:text-lg">{view.followerCount}</strong>
                          <span className="text-xs font-medium text-ink/65">{t('người theo dõi')}</span>
                        </div>
                      )}
                      {(!view.locked || creator) && (
                        <>
                          {featureEnabled('follow') && view.followingCount !== undefined && (
                            <div className="inline-flex items-baseline gap-1.5">
                              <strong className="font-display text-base font-extrabold text-ink sm:text-lg">{view.followingCount}</strong>
                              <span className="text-xs font-medium text-ink/65">{t('đang theo dõi')}</span>
                            </div>
                          )}
                          <div className="inline-flex items-baseline gap-1.5">
                            <strong className="font-display text-base font-extrabold text-ink sm:text-lg">{postCount}</strong>
                            <span className="text-xs font-medium text-ink/65">{t('bài đăng')}</span>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {!self && (
                  <div className="flex flex-wrap items-center gap-2 pb-0.5">
                    {/* KOL/KOC không theo dõi mới, nhưng vẫn bỏ theo dõi được. */}
                    {featureEnabled('follow') && creator && (!koc || view.following) && (view.following
                      ? <button type="button" className={outline} onClick={() => setShowUnfollowConfirm(true)}>{t('Đang theo dõi')}</button>
                      : <button type="button" className={primary} onClick={() => void act('follow', { targetId: targetId })}>{t('Theo dõi')}</button>)}
                    {friend
                      ? <>
                          <span className={`${pill} bg-sage-50 text-sage-800`}><Check size={13} />{' '}{t('Bạn bè')}</span>
                          <button
                            type="button"
                            className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-bold text-red-700 transition hover:bg-red-100 disabled:opacity-50"
                            onClick={() => setShowUnfriendConfirm(true)}
                          >{t('Huỷ kết bạn')}</button>
                        </>
                      : incoming
                        ? <>
                          {!koc && !view.person.koc && <FriendRequestButton align="left" className={primary} confirmLabel={t('Chấp nhận')} onConfirm={sharePast15d => void act('request-response', { id: incoming.id, decision: 'accept', sharePast15d })}><Check size={13} />{' '}{t('Chấp nhận')}</FriendRequestButton>}
                          <button type="button" className={outline} onClick={() => void act('request-response', { id: incoming.id, decision: 'decline' })}>{t('Từ chối')}</button>
                        </>
                        : isRequested
                          ? <span className={`${pill} border border-black/[0.08] bg-sand-100/90 text-ink/75 font-semibold cursor-default select-none`}><Check size={13} className="text-sage-700" />{' '}{t('Đã gửi kết bạn')}</span>
                          : (koc || view.person.koc) ? null : <FriendRequestButton align="left" className={creator ? outline : primary} confirmLabel={t('Gửi lời mời')} onConfirm={sharePast15d => { setRequestSent(true); void act('request', { targetId: targetId, sharePast15d }) }}><UserPlus size={13} />{' '}{t('Kết bạn')}</FriendRequestButton>}
                    {snapshot && <ModerationMenu ownerId={targetId} ownerName={view.person.name} me={snapshot.me.id} subject={{ kind: 'profile' }} act={act} onBlocked={onBack}/>}
                  </div>
                )}
              </div>
            </div>
          </section>
          {actionError && <p role="alert" className="mt-3 rounded-2xl bg-red-50 px-4 py-2.5 text-xs font-semibold text-red-700">{actionError}</p>}

          {view.locked && !creator ? (
            <div className="mt-8 flex flex-col items-center gap-3 rounded-[28px] border border-dashed border-black/[0.1] bg-panel/60 px-6 py-16 text-center">
              <Lock size={30} className="text-ink/50" />
              <p className="font-bold text-ink">{t('Trang cá nhân này đã được giới hạn')}</p>
              <p className="max-w-xs text-xs leading-5 text-ink/65">{koc ? t('Người này giới hạn ai được xem trang cá nhân.') : t('Kết bạn với {0} để xem bài đăng và outfit.', view.person.name)}</p>
            </div>
          ) : (
            <section className="mt-7">
              <nav className="mb-5 flex border-b border-black/[0.08]" aria-label={t('Nội dung hồ sơ')}>
                {([['posts', t('Bài đăng')], ['outfits', t('Các bộ phối đồ')]] as const).map(([key, label]) => (
                  <button
                    key={key}
                    aria-pressed={tab === key}
                    onClick={() => setTab(key)}
                    className={`-mb-px border-b-2 px-5 py-2.5 text-sm font-bold transition ${tab === key ? 'border-ink text-ink' : 'border-transparent text-ink/65 hover:text-ink/70'}`}
                  >
                    {label}
                  </button>
                ))}
              </nav>

              {tab === 'outfits' ? (
                view.outfits.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-[28px] border border-dashed border-black/[0.1] bg-panel/60 p-10 text-center">
                    <span className="grid size-14 place-items-center rounded-2xl bg-sage-50 text-sage-700 shadow-xs">
                      <Images size={26} strokeWidth={1.7} />
                    </span>
                    <p className="mt-4 font-display text-base font-bold text-ink">{t('Chưa có outfit nào')}</p>
                    <p className="mt-1.5 text-xs text-ink/65">{view.person.name}{' '}{t('chưa chia sẻ outfit nào.')}</p>
                  </div>
                ) : (
                  <OutfitGrid outfits={view.outfits} onZoom={setZoom} />
                )
              ) : (
                <ProfileFeed polls={view.polls} posts={view.posts} onZoom={setZoom} onOpenKocPost={setKocPostId} actions={snapshot ? { me: snapshot.me.id, act, onBlocked: onBack } : undefined} />
              )}
            </section>
          )}

        </fieldset>
      )}

      {showUnfriendConfirm && view && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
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
                  void act('unfriend', { targetId: targetId })
                }}
                className="flex-1 rounded-full bg-red-600 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-red-700 active:scale-95"
              >{t('Xác nhận huỷ')}</button>
            </div>
          </div>
        </div>
      )}

      {showUnfollowConfirm && view && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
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
                  void act('unfollow', { targetId: targetId })
                }}
                className="flex-1 rounded-full bg-ink py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-black active:scale-95"
              >{t('Bỏ theo dõi')}</button>
            </div>
          </div>
        </div>
      )}

      {kocPostId && (
        <KocPostDetailDialog
          key={kocPostId}
          postId={kocPostId}
          onClose={() => setKocPostId(null)}
          onRemix={onRemix ? post => { setKocPostId(null); onRemix(post) } : undefined}
        />
      )}

      <ImageLightbox
        open={Boolean(zoom)}
        src={zoom ?? ''}
        alt={t('Chi tiết outfit')}
        onClose={() => setZoom(null)}
      />
    </main>
  )
}
