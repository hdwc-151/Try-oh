import { ArrowLeft, BadgeCheck, Loader2, Plus, Sparkles, UserMinus, Users } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { SocialSnapshot } from '../../../server/social/types'
import type { AppView } from '../../navigation'
import { socialApi } from '../../services/social-api'
import type { AuthUser } from '../../types/auth'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { Avatar } from '../../shared/components/Avatar'
import { PostCard } from '../social/PostCard'
import { PostComposer } from '../social/PostComposer'
import { PollCard } from '../social/Voting'
import { UserProfileModal } from '../social/UserProfileModal'
import { partnerPath } from '../../shared/account/policy-catalog'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import { partnerCopy } from '../partners/partner-copy'

export function KocStudioPage({
  user,
  onNavigate,
  onOpenUserProfile,
}: {
  user: AuthUser
  onNavigate: (view: AppView) => void
  onOpenUserProfile?: (id: string) => void
}) {
  const isCreator = user.role === 'koc' || user.role === 'admin'
  const { language } = useWebLanguage()
  const [data, setData] = useState<SocialSnapshot | null>(null)
  const [error, setError] = useState('')
  const [compose, setCompose] = useState(false)
  const [zoom, setZoom] = useState<string | null>(null)
  const [busyId, setBusyId] = useState('')
  const [profileTarget, setProfileTarget] = useState<{ id: string } | null>(null)
  const [unfollowTarget, setUnfollowTarget] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    let active = true
    socialApi.snapshot()
      .then((value) => { if (active) setData(value) })
      .catch((cause) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Không thể tải KOL/KOC.')
      })
    return () => { active = false }
  }, [])

  const act = async (action: string, body: Record<string, unknown>, busyKey = '') => {
    setBusyId(busyKey)
    setError('')
    try {
      setData(await socialApi.act(action, body))
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Thao tác thất bại.')
      return false
    } finally {
      setBusyId('')
    }
  }

  const openProfile = (id: string) => {
    if (onOpenUserProfile) {
      onOpenUserProfile(id)
    } else {
      setProfileTarget({ id })
    }
  }

  const creatorPosts = data?.creatorFeed.filter((post) => post.owner.id === user.id) ?? []
  const creatorPolls = data?.polls.filter(
    (poll) => poll.owner.id === user.id || (poll.owner.creator && data.followingIds.includes(poll.owner.id)),
  ) ?? []
  const followers = data?.creators.find((item) => item.person.id === user.id)?.followerCount ?? 0

  return (
    <main className="mx-auto w-full max-w-[1120px] px-3 py-5 sm:px-6 sm:py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => onNavigate('feed')}
            className="grid size-10 place-items-center rounded-full border border-black/10 bg-white shadow-xs transition hover:bg-black/5 active:scale-95"
            aria-label="Quay lại"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[.18em] text-sage-700">Fitsy creator</p>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">
              {isCreator ? 'Không gian KOL/KOC' : 'KOL/KOC bạn theo dõi'}
            </h1>
          </div>
        </div>
        {isCreator && <div className="flex flex-wrap items-center gap-2">
          <a href={partnerPath} className="inline-flex min-h-11 items-center rounded-full border border-ink/15 px-4 text-sm font-semibold hover:bg-ink/5">
            {partnerCopy[language].heading}
          </a>
          <button
            onClick={() => setCompose((current) => !current)}
            className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black active:scale-95"
          >
            <Plus size={16} /> Tải outfit
          </button>
        </div>}
      </header>

      {error && (
        <p role="alert" className="mb-5 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700 border border-red-200">
          {error}
        </p>
      )}

      {!data ? (
        <div className="grid min-h-64 place-items-center text-ink/40">
          <Loader2 className="animate-spin" />
        </div>
      ) : (
        <>
          {isCreator && (
            <>
              <section className="mb-6 grid grid-cols-2 gap-3">
                <div className="rounded-3xl bg-[#15251f] p-5 text-white shadow-xs">
                  <Users className="mb-5 text-sage-300" />
                  <b className="text-3xl">{followers}</b>
                  <p className="text-xs text-white/55">Người theo dõi</p>
                </div>
                <div className="rounded-3xl bg-sage-100 p-5 shadow-xs">
                  <Sparkles className="mb-5 text-sage-700" />
                  <b className="text-3xl">{creatorPosts.length}</b>
                  <p className="text-xs text-ink/55">Bài đã đăng</p>
                </div>
              </section>
              {compose && (
                <PostComposer
                  data={data}
                  initialVisibility="public"
                  onPublished={(snapshot) => {
                    setData(snapshot)
                    setCompose(false)
                  }}
                  onCancel={() => setCompose(false)}
                />
              )}
            </>
          )}

          {!isCreator && (
            <section className="mb-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
                  <Users size={16} className="text-sage-700" />
                  Danh sách KOL/KOC nổi bật
                </h2>
                <span className="text-xs text-ink/40">{data.creators.length} tài khoản</span>
              </div>
              <div className="flex gap-4 overflow-x-auto pb-4 pt-1">
                {data.creators.length ? (
                  data.creators.map((item) => (
                    <article
                      key={item.person.id}
                      className="flex w-60 shrink-0 flex-col justify-between rounded-[26px] border border-black/[0.08] bg-white p-5 shadow-xs transition hover:border-black/15 hover:shadow-md"
                    >
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => openProfile(item.person.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            openProfile(item.person.id)
                          }
                        }}
                        className="group flex cursor-pointer flex-col items-center text-center"
                      >
                        <div className="size-16 overflow-hidden rounded-full border-2 border-black/5 bg-sand-100 shadow-xs transition-transform group-hover:scale-105">
                          <Avatar
                            name={item.person.name}
                            src={item.person.avatar}
                            className="size-full text-base font-extrabold"
                          />
                        </div>
                        <div className="mt-2.5 flex max-w-full items-center justify-center gap-1 px-1">
                          <h3 className="truncate text-sm font-bold text-ink transition-colors group-hover:text-sage-800">
                            {item.person.name}
                          </h3>
                          <BadgeCheck size={16} className="shrink-0 text-violet-500" aria-label="KOL/KOC" />
                        </div>
                        <p className="truncate text-xs text-ink/45">@{item.person.username}</p>
                        <p className="mt-1 text-[11px] font-semibold text-sage-800">
                          {item.followerCount} người theo dõi
                        </p>
                      </div>

                      <div className="mt-5 flex flex-col gap-2">
                        <button
                          type="button"
                          onClick={() => openProfile(item.person.id)}
                          className="w-full rounded-full border border-black/10 bg-white py-2 text-xs font-bold text-ink/80 transition hover:bg-black/5 active:scale-95"
                        >
                          Xem hồ sơ
                        </button>
                        <button
                          type="button"
                          disabled={busyId === item.person.id}
                          onClick={() => {
                            if (item.following) {
                              setUnfollowTarget({ id: item.person.id, name: item.person.name })
                            } else {
                              void act('follow', { targetId: item.person.id }, item.person.id)
                            }
                          }}
                          className={`w-full rounded-full py-2 text-xs font-bold transition active:scale-95 ${
                            item.following
                              ? 'border border-black/10 bg-sand-100/80 text-ink/70 hover:border-red-200 hover:bg-red-50 hover:text-red-600'
                              : 'bg-[#16171b] text-white shadow-xs hover:bg-black'
                          }`}
                        >
                          {item.following ? 'Đang theo dõi' : 'Theo dõi'}
                        </button>
                      </div>
                    </article>
                  ))
                ) : (
                  <p className="text-sm text-ink/45">Chưa có tài khoản KOL/KOC nào.</p>
                )}
              </div>
            </section>
          )}

          {isCreator && (
            <section>
              <h2 className="mb-4 font-display text-xl font-bold">Bài đăng của bạn</h2>
              {creatorPosts.length ? (
                creatorPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    me={data.me.id}
                    onZoom={setZoom}
                    onDelete={(id) => void act('post-delete', { id })}
                    onProfile={(id) => openProfile(id)}
                  />
                ))
              ) : (
                <div className="rounded-3xl border border-dashed border-black/10 bg-white/60 p-10 text-center text-sm text-ink/45">
                  Tải outfit đầu tiên để bắt đầu.
                </div>
              )}
              {creatorPolls.map((poll) => (
                <PollCard
                  key={poll.id}
                  poll={poll}
                  me={data.me.id}
                  act={act}
                  onZoom={setZoom}
                  onProfile={(id) => openProfile(id)}
                />
              ))}
            </section>
          )}
        </>
      )}

      {/* Modal xác nhận bỏ theo dõi */}
      {unfollowTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setUnfollowTarget(null)}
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
              <strong className="font-semibold text-ink">{unfollowTarget.name}</strong> không?
            </p>
            <div className="mt-6 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setUnfollowTarget(null)}
                className="flex-1 rounded-full border border-black/10 bg-white py-2.5 text-xs font-bold text-ink/70 transition hover:bg-black/5"
              >
                Giữ lại
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = unfollowTarget
                  setUnfollowTarget(null)
                  void act('unfollow', { targetId: target.id }, target.id)
                }}
                className="flex-1 rounded-full bg-ink py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-black active:scale-95"
              >
                Bỏ theo dõi
              </button>
            </div>
          </div>
        </div>
      )}

      {profileTarget && data && (
        <UserProfileModal
          id={profileTarget.id}
          data={data}
          act={act}
          onClose={() => setProfileTarget(null)}
          onZoom={setZoom}
        />
      )}

      <ImageLightbox open={Boolean(zoom)} src={zoom ?? ''} alt="Outfit KOL/KOC" onClose={() => setZoom(null)} />
    </main>
  )
}
