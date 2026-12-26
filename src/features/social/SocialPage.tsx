import { featureEnabled } from '../../lib/features'
import { useCallback, useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { ImageIcon, Loader2, AlertCircle, Plus, Shirt, Upload } from 'lucide-react'
import type { KocFeedPost } from '../../../server/koc/types'
import type { SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { FriendsPanel } from './FriendsPanel'
import { InspirationFeed, type InspirationOverrides } from './InspirationFeed'
import { KocPostDetailDialog } from './KocPostDetailDialog'
import { UserProfileModal } from './UserProfileModal'
import { PollCard } from './Voting'
import { PostComposer } from './PostComposer'
import { useOnPublished } from './publish-queue'
import { PostCard } from './PostCard'
import { RoundTool, ToolRail } from '../../shared/components/RoundTool'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { FEED_PAGE_SIZE, mergeFeed } from '../../shared/social/feed'
import './social.css'
import { t } from '../../i18n'

export type Act = (action: string, body: Record<string, unknown>) => Promise<boolean>

type FeedTab = 'feed' | 'cam-hung'
// Tab "Cảm hứng" (bài KOC) chỉ có khi luồng KOC đã bật.
const feedTabs = (): Array<{ id: FeedTab; label: string }> => [
  { id: 'feed', label: t('Bảng tin') },
  ...(featureEnabled('koc') ? [{ id: 'cam-hung' as const, label: t('Cảm hứng') }] : []),
]
const readFeedTab = (): FeedTab => featureEnabled('koc') && new URLSearchParams(location.search).get('tab') === 'cam-hung' ? 'cam-hung' : 'feed'
const readFriendsTab = () => {
  const requested = new URLSearchParams(location.search).get('tab')
  return requested === 'requests' || requested === 'groups' ? requested : 'friends'
}
const readKocParam = () => (featureEnabled('koc') ? new URLSearchParams(location.search).get('koc') : null)
/** Đường dẫn hiện tại với vài tham số query được đặt lại (null = bỏ). */
const urlWith = (changes: Record<string, string | null>) => {
  const params = new URLSearchParams(location.search)
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) params.delete(key)
    else params.set(key, value)
  }
  const search = params.toString()
  return `${location.pathname}${search ? `?${search}` : ''}${location.hash}`
}
type HistoryState = Record<string, unknown> | null
const historyState = () => (history.state && typeof history.state === 'object' ? history.state as HistoryState : null)

/**
 * koc: tài khoản KOL/KOC (không gồm admin), ẩn kết bạn, tạo bình chọn, bỏ phiếu, theo dõi.
 * KOC đăng bài qua KOC Studio (có duyệt) nên nút tải outfit mở onOpenKocStudio thay cho khung đăng bài.
 * Chế độ feed có hai tab: "Bảng tin" (bạn bè) và "Cảm hứng" (?tab=cam-hung, bài KOC).
 * Chi tiết bài KOC mở bằng ?koc=<id>; nút Back đóng hộp thoại.
 * onRemix: "Phối lại" một bài KOC (App đưa món vào phòng thử).
 */
export function SocialPage({ mode, composeSignal = 0, onCreateOutfit, onOpenUserProfile, onOpenKocStudio, onRemix, koc = false }: { mode: 'feed' | 'friends'; onCreateOutfit: () => void; composeSignal?: number; onOpenUserProfile?: (id: string) => void; onOpenKocStudio?: () => void; onRemix?: (post: KocFeedPost) => void; koc?: boolean }) {
  const [data, setData] = useState<SocialSnapshot | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState(readFriendsTab)
  const [compose, setCompose] = useState(() => !koc && new URLSearchParams(location.search).get('compose') === '1')
  const pollId = new URLSearchParams(location.search).get('poll')
  const [profileTarget, setProfileTarget] = useState<{ id: string; inviteCode?: string } | null>(null)
  const [zoom, setZoom] = useState<string | null>(null)
  const [feedTab, setFeedTab] = useState<FeedTab>(() => mode === 'feed' ? readFeedTab() : 'feed')
  const [kocPostId, setKocPostId] = useState<string | null>(readKocParam)
  const [overrides, setOverrides] = useState<InspirationOverrides>({})
  // Số mục bảng tin đang hiện; "Xem thêm" tăng dần để không vẽ cả trăm bài một lúc.
  const [visibleCount, setVisibleCount] = useState(FEED_PAGE_SIZE)
  const [notice, setNotice] = useState('')
  const [hiddenPostId, setHiddenPostId] = useState<string | null>(null)
  useEffect(() => {
    if (!hiddenPostId) return
    const timer = window.setTimeout(() => setHiddenPostId(null), 6_000)
    return () => window.clearTimeout(timer)
  }, [hiddenPostId])
  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 4_000)
    return () => window.clearTimeout(timer)
  }, [notice])
  // Vị trí cuộn lúc mở hộp thoại: Back đóng hộp thoại thì trả lại (App cuộn lên đầu khi có popstate).
  const kocScroll = useRef<number | null>(null)
  const kocOpen = useRef(kocPostId !== null)
  kocOpen.current = kocPostId !== null

  useEffect(() => {
    const onPop = () => {
      const next = readKocParam()
      if (!next && kocScroll.current !== null) {
        const top = kocScroll.current
        kocScroll.current = null
        requestAnimationFrame(() => window.scrollTo({ top }))
      }
      if (mode === 'feed') setFeedTab(readFeedTab())
      else setTab(readFriendsTab())
      setKocPostId(next)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [mode])

  const selectFeedTab = (next: FeedTab) => {
    if (next === feedTab) return
    history.pushState(historyState(), '', urlWith({ tab: next === 'cam-hung' ? 'cam-hung' : null, poll: null }))
    setFeedTab(next)
  }
  const onFeedTabKey = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    const tabs = feedTabs()
    const index = tabs.findIndex(item => item.id === feedTab)
    const target = event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
        : event.key === 'Home' ? 0
          : event.key === 'End' ? tabs.length - 1
            : -1
    if (target < 0) return
    event.preventDefault()
    const next = tabs[target]!.id
    selectFeedTab(next)
    document.getElementById(`feed-tab-${next}`)?.focus()
  }

  const openKocPost = (id: string) => {
    if (!kocOpen.current) kocScroll.current = window.scrollY
    if (kocOpen.current) history.replaceState(historyState(), '', urlWith({ koc: id }))
    else history.pushState({ ...historyState(), kocDialog: true }, '', urlWith({ koc: id }))
    setKocPostId(id)
  }
  /** replace = true khi rời đi chỗ khác (hồ sơ, phòng thử): bỏ ?koc khỏi URL mà không lùi lịch sử. */
  const closeKocPost = (replace = false) => {
    const state = historyState()
    if (!replace && state?.kocDialog) {
      history.back()
    } else {
      const { kocDialog: _ignored, ...rest } = state ?? {}
      history.replaceState(Object.keys(rest).length ? rest : null, '', urlWith({ koc: null }))
      if (replace) kocScroll.current = null
    }
    setKocPostId(null)
  }
  /**
   * Rời hộp thoại sang chỗ khác (hồ sơ, phòng thử). Hộp thoại mở từ bảng tin có mục lịch sử riêng:
   * lùi mục đó trước rồi mới đi tiếp, để Back sau đó không gặp một bản sao của bảng tin.
   */
  const leaveKocPost = (then: () => void) => {
    if (!historyState()?.kocDialog) {
      closeKocPost(true)
      then()
      return
    }
    kocScroll.current = null
    setKocPostId(null)
    let done = false
    const finish = () => {
      if (done) return
      done = true
      window.removeEventListener('popstate', finish)
      window.clearTimeout(fallback)
      then()
    }
    window.addEventListener('popstate', finish)
    // Trình duyệt không phát popstate (hiếm): vẫn đi tiếp.
    const fallback = window.setTimeout(finish, 400)
    history.back()
  }

  // KOC đăng bài qua KOC Studio: lối tắt "Tải outfit" (?compose=1 hay nút tạo nhanh) đưa thẳng sang đó.
  const kocRedirected = useRef(false)
  useEffect(() => {
    if (!koc || !onOpenKocStudio || kocRedirected.current) return
    if (new URLSearchParams(location.search).get('compose') === '1' || (composeSignal > 0 && mode === 'feed')) {
      kocRedirected.current = true
      onOpenKocStudio()
    }
  }, [composeSignal, mode, koc, onOpenKocStudio])
  useEffect(() => {
    if (composeSignal > 0 && mode === 'feed' && !koc) {
      setCompose(true)
      setFeedTab(current => {
        if (current === 'cam-hung') history.replaceState(historyState(), '', urlWith({ tab: null }))
        return 'feed'
      })
    }
  }, [composeSignal, mode, koc])
  const openComposer = (toggle = false) => {
    if (koc && onOpenKocStudio) onOpenKocStudio()
    else {
      if (feedTab === 'cam-hung') { selectFeedTab('feed'); setCompose(true); return }
      setCompose(value => toggle ? !value : true)
    }
  }

  // Lượt tải bắt đầu trước khi bài đăng xong thì chưa có bài đó: không để nó đè lên dữ liệu mới.
  const publishedCount = useRef(0)
  useOnPublished(snapshot => { publishedCount.current += 1; setData(snapshot) })
  const refresh = useCallback(async () => {
    const startedAt = publishedCount.current
    try { const snapshot = await socialApi.snapshot(); if (startedAt === publishedCount.current) setData(snapshot); setError('') } catch (e) { setError(e instanceof Error ? e.message : t('Không thể tải dữ liệu.')) }
  }, [])

  // Tải lại khi quay lại tab (dữ liệu có thể đã cũ) và định kỳ 2 phút khi tab đang mở,
  // thay vì 30 giây/lần: mỗi lần tải là cả snapshot mạng xã hội.
  useEffect(() => {
    void refresh()
    let last = Date.now()
    const reload = () => { last = Date.now(); void refresh() }
    const onVisible = () => { if (!document.hidden && Date.now() - last > 15_000) reload() }
    const timer = window.setInterval(() => { if (!document.hidden) reload() }, 120_000)
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [refresh])

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setZoom(null) }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [])

  const hasProfileTarget = Boolean(profileTarget)
  useEffect(() => {
    if (!hasProfileTarget) return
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
  }, [hasProfileTarget])

  useEffect(() => {
    if (data && location.hash.startsWith('#poll-')) document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- cuộn tới bình chọn khi số bình chọn đổi, không phải mỗi lần làm mới
  }, [data?.polls.length])

  // Chỉ chặn bấm trùng khi đang gửi; không khoá cả trang.
  const act: Act = async (action, body) => {
    if (busy) return false
    setBusy(true); setError('')
    try { setData(await socialApi.act(action, body)); return true } catch (e) { setError(e instanceof Error ? e.message : t('Thao tác thất bại.')); return false } finally { setBusy(false) }
  }

  const openProfile = (id: string, inviteCode?: string) => {
    // Điện thoại và máy tính đều chuyển hẳn sang trang hồ sơ đầy đủ. Chỉ mở bằng mã mời (cần kèm mã để
    // gửi lời mời) thì vẫn dùng bảng hồ sơ nổi, vì trang đầy đủ chưa nhận mã mời.
    if (onOpenUserProfile && (!inviteCode || !data)) {
      onOpenUserProfile(id)
    } else if (data) {
      setProfileTarget({ id, inviteCode })
    }
  }

  const friendsTabs = [
    { id: 'friends', label: t('Bạn bè'), badge: 0 },
    { id: 'requests', label: t('Lời mời'), badge: data?.incoming.length ?? 0 },
    { id: 'groups', label: t('Nhóm'), badge: 0 },
  ]
  const selectFriendsTab = (id: string) => { history.replaceState(historyState(), '', urlWith({ tab: id === 'friends' ? null : id })); setTab(id) }
  const wideTitle = mode === 'friends'
    ? friendsTabs.find(item => item.id === tab)?.label ?? t('Bạn bè')
    : feedTab === 'cam-hung' ? t('Cảm hứng') : t('Bảng tin')
  const showCompose = mode === 'feed' && !!data && (data.posts.length > 0 || data.polls.length > 0)

  return (
    <main className={`social-page mx-auto px-3 pb-6 pt-4 text-ink sm:px-6 sm:pb-20 sm:pt-8 ${mode === 'feed' ? 'max-w-[1080px]' : 'max-w-[960px]'}`}>
      <div className={showCompose ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:grid-rows-[auto_1fr] lg:gap-x-6' : undefined}>
      <header className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">
          {/* Màn rộng không còn hàng nút đổi mục (đã có ở thanh bên trái) nên tiêu đề nói đang ở mục nào. */}
          <span className="lg:hidden">{mode === 'feed' ? t('Bảng tin') : t('Bạn bè')}</span>
          <span className="hidden lg:inline">{wideTitle}</span>
        </h1>
        {/* Màn rộng đổi mục ở thanh bên trái, nên lời mời đang chờ cần một chỗ nhìn thấy ngay. */}
        {mode === 'friends' && tab !== 'requests' && !!data?.incoming.length && (
          <button type="button" onClick={() => selectFriendsTab('requests')} className="hidden min-h-9 items-center rounded-full bg-ink px-3.5 text-xs font-bold text-canvas lg:inline-flex">{t('{0} lời mời mới', data.incoming.length)}</button>
        )}
      </header>

      {/* Bảng tin trống đã có nút đăng ở giữa, không lặp thêm nút. */}
      {showCompose && (
        <ToolRail>
          <RoundTool primary label={t('Đăng bộ đồ')} guide={compose ? undefined : 'post-open'} onClick={() => openComposer(true)}><Plus size={22} aria-hidden="true" /></RoundTool>
        </ToolRail>
      )}

      <div className="min-w-0">

      {mode === 'feed' && feedTabs().length > 1 && (
        <div role="tablist" aria-label={t('Bảng tin')} className="mb-5 inline-flex rounded-full border border-black/[0.08] bg-white/70 p-1 shadow-sm lg:hidden">
          {feedTabs().map(item => (
            <button
              key={item.id}
              id={`feed-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={feedTab === item.id}
              aria-controls={`feed-panel-${item.id}`}
              tabIndex={feedTab === item.id ? 0 : -1}
              onClick={() => selectFeedTab(item.id)}
              onKeyDown={onFeedTabKey}
              className={`rounded-full px-4 py-2 text-xs font-bold transition ${feedTab === item.id ? 'bg-[#16171b] text-white shadow-md' : 'text-ink/70 hover:text-ink'}`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {mode === 'feed' && feedTab === 'cam-hung' ? (
        <div id="feed-panel-cam-hung" role="tabpanel" aria-labelledby="feed-tab-cam-hung">
          <InspirationFeed koc={koc} onOpenPost={openKocPost} onOpenProfile={id => openProfile(id)} overrides={overrides} />
        </div>
      ) : (
      <div id={mode === 'feed' ? 'feed-panel-feed' : undefined} role={mode === 'feed' ? 'tabpanel' : undefined} aria-labelledby={mode === 'feed' ? 'feed-tab-feed' : undefined}>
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
            <p className="font-bold text-ink">{t('Chưa tải được bảng tin')}</p>
            <p className="mt-1 text-sm text-ink/65">{t('Kết nối hoặc dữ liệu tài khoản đang có vấn đề.')}</p>
          </div>
          <button onClick={() => { setError(''); void refresh() }} className="rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md hover:bg-black">{t('Thử lại')}</button>
        </div>
      ) : !data ? (
        <div className="flex min-h-64 items-center justify-center text-ink/65" role="status">
          <div className="text-center">
            <Loader2 size={28} className="mx-auto mb-3 animate-spin" />
            <p className="text-sm font-medium">{t('Đang tải vòng kết nối…')}</p>
          </div>
        </div>
      ) : (
        <div className="block" aria-busy={busy}>
          <div className="min-w-0">
            {mode === 'friends' ? (
              <>
                <nav className="mb-5 flex flex-wrap gap-2 lg:hidden" aria-label={t('Bạn bè')}>
                  {friendsTabs.map(({ id, label, badge }) => (
                    <button
                      key={id}
                      aria-pressed={tab === id}
                      onClick={() => selectFriendsTab(id)}
                      className={`rounded-full px-4 py-2 text-xs font-semibold transition ${tab === id ? 'bg-[#16171b] text-white shadow-md' : 'bg-white/70 text-ink/70 border border-black/[0.08] hover:bg-white hover:text-ink'}`}
                    >
                      {label}
                      {badge > 0 && <span className="ml-1.5 rounded-full bg-sage-600 px-1.5 py-0.5 text-[11px] text-white">{badge}</span>}
                    </button>
                  ))}
                </nav>
                <FriendsPanel data={data} tab={tab} act={act} onProfile={openProfile} koc={koc} />
              </>
            ) : (
              <>
                {compose && <PostComposer data={data} allowPoll={!koc} allowSavedOutfits onQueued={() => setCompose(false)} onCancel={() => setCompose(false)} />}

                {!compose && data.posts.length === 0 && data.polls.length === 0 && (
                  <div className="flex flex-col items-center gap-4 rounded-[22px] border border-black/[0.07] bg-white/70 p-8 text-center backdrop-blur-sm sm:p-12">
                    <span className="grid size-14 place-items-center rounded-2xl bg-sage-50 text-sage-600">
                      <ImageIcon size={26} strokeWidth={1.5} />
                    </span>
                    <h2 className="font-bold text-ink">{t('Bảng tin còn trống')}</h2>
                    {/* Người mới chưa có bộ nào để đăng: nút chính dẫn tới Phòng thử, đăng ảnh có sẵn là lựa chọn phụ. */}
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        onClick={onCreateOutfit}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#16171b] px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black"
                      >
                        <Shirt size={15} />{' '}{t('Vào phòng thử')}</button>
                      <button
                        onClick={() => openComposer()}
                        data-guide={compose ? undefined : 'post-open'}
                        className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-black/10 bg-white px-5 py-2.5 text-sm font-bold text-ink transition hover:border-black/25"
                      >
                        <Upload size={15} />{' '}{t('Đăng ảnh có sẵn')}</button>
                    </div>
                  </div>
                )}

                {pollId && (
                  <p className="mb-4">
                    <a href="/bang-tin" className="inline-flex items-center gap-1 text-xs font-semibold text-sage-700 underline underline-offset-4">{t('← Tất cả bình chọn')}</a>
                  </p>
                )}
                {pollId && !data.polls.some(p => p.id === pollId) && (
                  <div className="rounded-[22px] border border-black/[0.07] bg-white/70 px-6 py-8 text-center text-sm text-ink/65">{t('Bình chọn đã kết thúc hoặc không còn khả dụng.')}</div>
                )}

                {(() => {
                  // Bài và bình chọn xếp chung theo thời gian; bình chọn còn mở đang chờ mình chọn lên đầu.
                  const entries = pollId
                    ? mergeFeed([], data.polls.filter(p => p.id === pollId))
                    : mergeFeed(data.posts, data.polls, p => !koc && !p.closed && !p.myVote && p.owner.id !== data.me.id && p.expiresAt > Date.now())
                  const shown = entries.slice(0, visibleCount)
                  return <>
                    {shown.map(entry => entry.kind === 'post'
                      ? <PostCard key={`post-${entry.id}`} post={entry.post} me={data.me.id} act={act} onNotice={setNotice} onHidden={setHiddenPostId} onZoom={setZoom} onDelete={id => act('post-delete', { id })} onProfile={id => openProfile(id)}/>
                      : <PollCard key={`poll-${entry.id}`} poll={entry.poll} me={data.me.id} act={act} onNotice={setNotice} onZoom={setZoom} friends={data.friends} onProfile={id => openProfile(id)} canVote={!koc} onOpenKocPost={openKocPost}/>)}
                    {entries.length > shown.length && (
                      <button type="button" onClick={() => setVisibleCount(count => count + FEED_PAGE_SIZE)} className="mx-auto mt-2 block rounded-full border border-black/[0.1] bg-white px-6 py-2.5 text-sm font-bold text-ink shadow-sm hover:bg-black/[0.03]">
                        {t('Xem thêm')}
                      </button>
                    )}
                  </>
                })()}
              </>
            )}
          </div>
        </div>
      )}
      </div>
      )}
      </div>
      </div>

      {profileTarget && data && (
        <UserProfileModal key={profileTarget.id} id={profileTarget.id} inviteCode={profileTarget.inviteCode} data={data} act={act} koc={koc} onClose={() => setProfileTarget(null)} onZoom={setZoom} onOpenKocPost={openKocPost} />
      )}

      {kocPostId && (
        <KocPostDetailDialog
          key={kocPostId}
          postId={kocPostId}
          onClose={() => closeKocPost()}
          onRemix={onRemix ? post => leaveKocPost(() => { setProfileTarget(null); onRemix(post) }) : undefined}
          onOpenProfile={id => leaveKocPost(() => openProfile(id))}
          onSavedChange={(id, saved) => setOverrides(current => ({ ...current, [id]: { ...current[id], saved } }))}
          onHidden={id => setOverrides(current => ({ ...current, [id]: { ...current[id], hidden: true } }))}
        />
      )}

      {notice && <p role="status" className="fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#16171b] px-5 py-3 text-sm font-semibold text-white shadow-xl sm:bottom-8">{notice}</p>}

      {hiddenPostId && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 flex -translate-x-1/2 items-center gap-4 whitespace-nowrap rounded-full bg-[#16171b] px-5 py-3 text-sm font-semibold text-white shadow-xl sm:bottom-8">
          {t('Đã ẩn bài đăng.')}
          <button type="button" className="font-bold underline underline-offset-4" onClick={() => { const id = hiddenPostId; setHiddenPostId(null); void act('post-unhide', { id }) }}>{t('Hoàn tác')}</button>
        </div>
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
