import { useCallback, useEffect, useState } from 'react'
import { ImageIcon, Loader2, AlertCircle, Upload } from 'lucide-react'
import type { SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { FriendsPanel } from './FriendsPanel'
import { UserProfileModal } from './UserProfileModal'
import { PollCard } from './Voting'
import { PostComposer } from './PostComposer'
import { PostCard } from './PostCard'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import './social.css'

export type Act = (action: string, body: Record<string, unknown>) => Promise<boolean>

export function SocialPage({ mode, composeSignal = 0, onOpenUserProfile }: { mode: 'feed' | 'friends'; onCreateOutfit: () => void; composeSignal?: number; onOpenUserProfile?: (id: string) => void }) {
  const [data, setData] = useState<SocialSnapshot | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState(() => {
    const requested = new URLSearchParams(location.search).get('tab')
    return requested === 'requests' || requested === 'groups' ? requested : 'friends'
  })
  const [compose, setCompose] = useState(() => new URLSearchParams(location.search).get('compose') === '1')
  const pollId = new URLSearchParams(location.search).get('poll')
  const [profileTarget, setProfileTarget] = useState<{ id: string; inviteCode?: string } | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)

  useEffect(() => {
    if (composeSignal > 0 && mode === 'feed') setCompose(true)
  }, [composeSignal, mode])

  const refresh = useCallback(async () => {
    try { setData(await socialApi.snapshot()); setError('') } catch (e) { setError(e instanceof Error ? e.message : 'Không thể tải dữ liệu.') }
  }, [])

  useEffect(() => {
    void refresh()
    const timer = window.setInterval(() => { if (!document.hidden) void refresh() }, 30_000)
    return () => window.clearInterval(timer)
  }, [refresh])

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setZoom(null) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  useEffect(() => {
    if (!profileTarget) return
    const previous = document.activeElement as HTMLElement | null
    const dialogs = document.querySelectorAll<HTMLElement>('.social-overlay')
    const dialog = dialogs[dialogs.length - 1]
    const trap = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || !dialog) return
      const nodes = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),textarea,select,summary,[tabindex="0"]'))
      const first = nodes[0], last = nodes[nodes.length - 1]
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus() }
    }
    document.addEventListener('keydown', trap)
    return () => { document.removeEventListener('keydown', trap); previous?.focus() }
  }, [!!profileTarget])

  useEffect(() => {
    if (data && location.hash.startsWith('#poll-')) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' })
  }, [data?.polls.length])

  const act: Act = async (action, body) => {
    if (busy) return false
    setBusy(true); setError('')
    try { setData(await socialApi.act(action, body)); return true } catch (e) { setError(e instanceof Error ? e.message : 'Thao tác thất bại.'); return false } finally { setBusy(false) }
  }

  const openProfile = (id: string, inviteCode?: string) => {
    // Trên desktop (≥ md): chuyển hẳn sang trang hồ sơ đầy đủ
    const isDesktop = typeof window !== 'undefined' && (window.innerWidth >= 768 || window.matchMedia('(min-width: 768px)').matches)
    if (onOpenUserProfile && isDesktop) {
      onOpenUserProfile(id)
    } else {
      setProfileTarget({ id, inviteCode })
    }
  }

  const friendsTabs = [
    { id: 'friends', label: 'Bạn bè', badge: 0 },
    { id: 'requests', label: 'Lời mời', badge: data?.incoming.length ?? 0 },
    { id: 'groups', label: 'Nhóm', badge: 0 },
  ]

  return (
    <main className={`social-page mx-auto px-3 pb-6 pt-4 text-ink sm:px-6 sm:pb-20 sm:pt-8 ${mode === 'feed' ? 'max-w-[1080px]' : 'max-w-[1320px]'}`}>
      {/* Page header */}
      <header className="mb-5 flex flex-col gap-3 sm:mb-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {mode === 'feed' ? 'Bảng tin' : 'Bạn bè'}
          </h1>
        </div>
        {mode === 'feed' && (
          <button
            onClick={() => setCompose(!compose)}
            className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black hover:scale-[1.02]"
          >
            <Upload size={16} />
            Tải outfit
          </button>
        )}
      </header>

      {error && data && (
        <div role="alert" className="mb-5 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle size={16} className="shrink-0" />
          {error}
        </div>
      )}

      {!data && error ? (
        <div className="flex min-h-64 flex-col items-center justify-center gap-4 rounded-[22px] border border-red-200 bg-white/70 p-8 text-center" role="status">
          <AlertCircle size={28} className="text-red-500" />
          <div>
            <p className="font-bold text-ink">Chưa tải được bảng tin</p>
            <p className="mt-1 text-sm text-ink/50">Kết nối hoặc dữ liệu tài khoản đang có vấn đề.</p>
          </div>
          <button onClick={() => { setError(''); void refresh() }} className="rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-black">
            Thử lại
          </button>
        </div>
      ) : !data ? (
        <div className="flex min-h-64 items-center justify-center text-ink/35" role="status">
          <div className="text-center">
            <Loader2 size={28} className="mx-auto mb-3 animate-spin" />
            <p className="text-sm font-medium">Đang tải vòng kết nối…</p>
          </div>
        </div>
      ) : (
        <fieldset disabled={busy} className="block">
          <div className="min-w-0">
            {mode === 'friends' ? (
              <>
                {/* Tab bar */}
                <nav className="mb-5 flex flex-wrap gap-2" aria-label="Bạn bè">
                  {friendsTabs.map(({ id, label, badge }) => (
                    <button
                      key={id}
                      aria-pressed={tab === id}
                      onClick={() => setTab(id)}
                      className={`rounded-full px-4 py-2 text-xs font-semibold transition ${tab === id ? 'bg-[#16171b] text-white shadow-md' : 'bg-white/70 text-ink/60 border border-black/[0.08] hover:bg-white hover:text-ink'}`}
                    >
                      {label}
                      {badge > 0 && <span className="ml-1.5 rounded-full bg-sage-600 px-1.5 py-0.5 text-[9px] text-white">{badge}</span>}
                    </button>
                  ))}
                </nav>
                <FriendsPanel data={data} tab={tab} act={act} onProfile={openProfile} />
              </>
            ) : (
              <>
                {compose && <PostComposer data={data} onPublished={snapshot => { setData(snapshot); setCompose(false) }} onCancel={() => setCompose(false)} />}

                {data.posts.length === 0 && data.polls.length === 0 && (
                  <div className="flex flex-col items-center gap-4 rounded-[22px] border border-black/[0.07] bg-white/70 p-8 text-center backdrop-blur-sm sm:p-12">
                    <span className="grid size-14 place-items-center rounded-2xl bg-sage-50 text-sage-600">
                      <ImageIcon size={26} strokeWidth={1.5} />
                    </span>
                    <div>
                      <h2 className="font-bold text-ink">Chưa có outfit nào</h2>
                      <p className="mt-1 text-xs leading-5 text-ink/45">Tải ảnh để chia sẻ với bạn bè hoặc tạo bình chọn.</p>
                    </div>
                    <button
                      onClick={() => setCompose(true)}
                      className="inline-flex items-center gap-2 rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black"
                    >
                      <Upload size={15} /> Tải outfit đầu tiên
                    </button>
                  </div>
                )}

                {!pollId && data.posts.map(post => <PostCard key={post.id} post={post} me={data.me.id} onZoom={setZoom} onDelete={id=>void act('post-delete',{id})} onProfile={id=>openProfile(id)}/>)}

                {pollId && (
                  <p className="mb-4">
                    <a href="/bang-tin" className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 underline underline-offset-4">
                      ← Tất cả bình chọn
                    </a>
                  </p>
                )}
                {pollId && !data.polls.some(p => p.id === pollId) && (
                  <div className="rounded-[22px] border border-black/[0.07] bg-white/70 px-6 py-8 text-center text-sm text-ink/50">
                    Bình chọn đã bị xoá hoặc bạn không còn quyền xem.
                  </div>
                )}

                {data.polls.filter(p => !pollId || p.id === pollId).map(p => (
                  <PollCard key={p.id} poll={p} me={data.me.id} act={act} onZoom={setZoom} friends={data.friends} onProfile={id => openProfile(id)} />
                ))}
              </>
            )}
          </div>
        </fieldset>
      )}

      {profileTarget && data && (
        <UserProfileModal key={profileTarget.id} id={profileTarget.id} inviteCode={profileTarget.inviteCode} data={data} act={act} onClose={() => setProfileTarget(null)} onZoom={setZoom} />
      )}

      <ImageLightbox
        open={Boolean(zoom)}
        src={zoom ?? ''}
        alt="Chi tiết outfit"
        onClose={() => setZoom(null)}
      />
    </main>
  )
}
