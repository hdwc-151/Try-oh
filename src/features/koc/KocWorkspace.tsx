import { ArrowLeft, BarChart3, CalendarClock, Eye, Images, Loader2, Pencil, Plus, RotateCcw, ShoppingBag, Trash2, Undo2, Users } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { featureEnabled } from '../../lib/features'
import type { KocPost, KocPostStatus } from '../../../server/koc/types'
import type { SocialSnapshot } from '../../../server/social/types'
import type { AppView } from '../../navigation'
import { kocApi } from '../../services/koc-api'
import { socialApi } from '../../services/social-api'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import type { AuthUser } from '../../types/auth'
import { PostCard } from '../social/PostCard'
import { KocPostEditor } from './KocPostEditor'
import { KocPostPreview, type KocPreviewData } from './KocPostPreview'
import { KocPostStatsDialog, KocStatsPanel } from './KocStats'
import { formatDateTime, statusLabel, statusTone, tagLabel } from './koc-post-utils'
import { t } from '../../i18n'

type Tab = 'all' | KocPostStatus
const tabs: Array<{ id: Tab; label: string }> = [
  { id: 'all', label: t('Tất cả') },
  { id: 'draft', label: t('Nháp') },
  { id: 'pending', label: t('Chờ duyệt') },
  { id: 'scheduled', label: t('Đã lên lịch') },
  { id: 'published', label: t('Đã đăng') },
  { id: 'rejected', label: t('Bị từ chối') },
]

const emptyText: Record<Tab, string> = {
  all: t('Bạn chưa có bài nào. Bấm “Tạo bài” để bắt đầu.'),
  draft: t('Không có bản nháp nào.'),
  pending: t('Không có bài nào đang chờ duyệt.'),
  scheduled: t('Không có bài nào đã lên lịch.'),
  published: t('Chưa có bài nào được đăng.'),
  rejected: t('Không có bài nào bị từ chối.'),
}

type DeleteTarget = { kind: 'koc'; post: KocPost } | { kind: 'legacy'; id: string }

const message = (cause: unknown, fallback: string) => (cause instanceof Error ? cause.message : fallback)

const previewFromPost = (post: KocPost, ownerName: string): KocPreviewData => ({
  ownerName,
  title: post.title,
  caption: post.caption,
  imageUrls: post.imageUrls,
  styleTags: post.styleTags,
  occasionTags: post.occasionTags,
  affiliateDisclosed: post.affiliateDisclosed,
  items: post.items.map((item) => ({ ...item, key: String(item.position) })),
})

/** KOC Studio cho tài khoản KOL/KOC: soạn bài, gắn sản phẩm, gửi duyệt và theo dõi trạng thái. */
export function KocWorkspace({ user, onNavigate }: { user: AuthUser; onNavigate: (view: AppView) => void }) {
  const [posts, setPosts] = useState<KocPost[] | null>(null)
  const [legacyCount, setLegacyCount] = useState<number | undefined>()
  const [postsError, setPostsError] = useState('')
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null)
  const [snapshotError, setSnapshotError] = useState('')
  const [tab, setTab] = useState<Tab>('all')
  const [editing, setEditing] = useState<{ post: KocPost | null } | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null)
  const [previewPost, setPreviewPost] = useState<KocPost | null>(null)
  const [statsTarget, setStatsTarget] = useState<{ id: string; title: string } | null>(null)
  const closeStats = useCallback(() => setStatsTarget(null), [])
  const [zoom, setZoom] = useState<string | null>(null)
  const [highlightId, setHighlightId] = useState(() => new URLSearchParams(location.search).get('post') ?? '')
  // Bài cần mở (cuộn tới, chuyển tab) một lần sau khi danh sách sẵn sàng.
  const focusRequest = useRef(highlightId)
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([])

  const loadPosts = useCallback(() => {
    setPostsError('')
    kocApi.listPosts()
      .then((result) => { setPosts(result.items); setLegacyCount(result.legacyCount) })
      .catch((cause) => setPostsError(message(cause, t('Không tải được bài đăng của bạn.'))))
  }, [])

  const loadSnapshot = useCallback((force = false) => {
    setSnapshotError('')
    socialApi.snapshot({ force })
      .then(setSnapshot)
      .catch((cause) => setSnapshotError(message(cause, t('Không tải được bài đăng trước đây.'))))
  }, [])

  useEffect(() => { loadPosts(); loadSnapshot() }, [loadPosts, loadSnapshot])

  // Bài đăng trước khi có KOC Studio: có trong creatorFeed nhưng không có bài KOC cùng id.
  const legacyPosts = useMemo(() => {
    if (!posts || !snapshot) return []
    const ids = new Set(posts.map((post) => post.id))
    return snapshot.creatorFeed.filter((post) => post.owner.id === user.id && !ids.has(post.id))
  }, [posts, snapshot, user.id])

  const counts = useMemo(() => {
    const result: Record<Tab, number> = { all: 0, draft: 0, pending: 0, scheduled: 0, published: 0, rejected: 0 }
    for (const post of posts ?? []) { result[post.status] += 1; result.all += 1 }
    result.published += legacyPosts.length
    result.all += legacyPosts.length
    return result
  }, [posts, legacyPosts])

  const visiblePosts = useMemo(() => {
    const list = posts ?? []
    return tab === 'all' ? list : list.filter((post) => post.status === tab)
  }, [posts, tab])
  const showLegacy = tab === 'all' || tab === 'published'

  // Mở bài theo đường dẫn /koc?post=<id> (ví dụ từ thông báo duyệt bài).
  useEffect(() => {
    const id = focusRequest.current
    if (!id || !posts) return
    focusRequest.current = ''
    const target = posts.find((post) => post.id === id)
    if (!target) return
    setTab(target.status)
    requestAnimationFrame(() => {
      const element = document.getElementById(`koc-post-${id}`)
      element?.scrollIntoView?.({ block: 'center' })
      element?.focus()
    })
  }, [posts])

  const replacePost = (next: KocPost) => setPosts((current) => {
    const list = current ?? []
    return list.some((post) => post.id === next.id)
      ? list.map((post) => (post.id === next.id ? next : post))
      : [next, ...list]
  })

  const onSaved = (post: KocPost, outcome: 'draft' | 'submitted') => {
    replacePost(post)
    setEditing(null)
    setError('')
    focusRequest.current = post.id
    setHighlightId(post.id)
    if (outcome === 'draft') {
      setNotice(t('Đã lưu nháp.'))
    } else if (post.status === 'published') {
      // Chỉ KOC tin cậy mới được đăng ngay; máy chủ quyết định.
      setNotice(t('Bạn là KOC tin cậy nên bài đã được đăng ngay.'))
      socialApi.clearCache()
    } else if (post.status === 'scheduled') {
      setNotice(t('Bạn là KOC tin cậy nên bài không cần chờ duyệt. Bài sẽ tự đăng lúc {0}.', formatDateTime(post.scheduledAt)))
    } else {
      setNotice(t('Đã gửi duyệt. Bài sẽ hiện với mọi người sau khi được duyệt.'))
    }
  }

  const withdraw = async (post: KocPost) => {
    setBusyId(post.id)
    setError('')
    try {
      replacePost(await kocApi.withdrawPost(post.id))
      setNotice(t('Đã rút bài về nháp. Bạn có thể sửa rồi gửi lại.'))
    } catch (cause) {
      setError(message(cause, t('Không rút bài lại được.')))
    } finally {
      setBusyId('')
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    const id = deleteTarget.kind === 'koc' ? deleteTarget.post.id : deleteTarget.id
    setBusyId(id)
    setError('')
    try {
      if (deleteTarget.kind === 'koc') {
        await kocApi.deletePost(id)
        setPosts((current) => (current ?? []).filter((post) => post.id !== id))
        // Dòng social của bài đã đăng cũng bị gỡ: bỏ khỏi snapshot để nó không hiện lại thành "bài đăng trước đây".
        setSnapshot((current) => current && {
          ...current,
          creatorFeed: current.creatorFeed.filter((post) => post.id !== id),
          posts: current.posts.filter((post) => post.id !== id),
        })
        socialApi.clearCache()
      } else {
        setSnapshot(await socialApi.act('post-delete', { id }))
      }
      setNotice(t('Đã xoá bài.'))
      setDeleteTarget(null)
    } catch (cause) {
      setError(message(cause, t('Không xoá được bài.')))
      setDeleteTarget(null)
    } finally {
      setBusyId('')
    }
  }

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const delta = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
    const edge = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : -1
    if (!delta && edge < 0) return
    event.preventDefault()
    const next = edge >= 0 ? edge : (index + delta + tabs.length) % tabs.length
    setTab(tabs[next].id)
    tabRefs.current[next]?.focus()
  }

  return (
    <main className="mx-auto w-full max-w-[1120px] px-3 py-5 sm:px-6 sm:py-8">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('feed')}
            className="grid size-10 place-items-center rounded-full border border-black/10 bg-white shadow-sm transition hover:bg-black/5 active:scale-95"
            aria-label={t('Quay lại')}
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-sage-700">Fitsy creator</p>
            <h1 className="font-display text-2xl font-bold sm:text-3xl">KOC Studio</h1>
          </div>
        </div>
        <button
          type="button"
          onClick={() => { setEditing({ post: null }); setNotice('') }}
          className="flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-black active:scale-95"
        >
          <Plus size={16} aria-hidden="true" />{' '}{t('Tạo bài')}</button>
      </header>

      <div aria-live="polite" className="empty:hidden">
        {notice && <p className="mb-5 rounded-2xl border border-sage-300 bg-sage-50 px-4 py-3 text-sm text-sage-700">{notice}</p>}
      </div>
      {error && <p role="alert" className="mb-5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}

      <section className={`mb-6 grid gap-3 ${featureEnabled('follow') ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {featureEnabled('follow') && (
          <div className="rounded-3xl bg-[#15251f] p-5 text-white shadow-sm">
            <Users className="mb-5 text-sage-300" aria-hidden="true" />
            <b className="text-3xl">{snapshot ? snapshot.followerCount : '–'}</b>
            <p className="text-xs text-white/65">{t('Người theo dõi')}</p>
          </div>
        )}
        <div className="rounded-3xl bg-sage-100 p-5 shadow-sm">
          <Images className="mb-5 text-sage-700" aria-hidden="true" />
          <b className="text-3xl">{posts ? counts.published : '–'}</b>
          <p className="text-xs text-ink/70">{t('Bài đã đăng')}</p>
        </div>
      </section>

      <KocStatsPanel onOpenPost={(id, title) => setStatsTarget({ id, title })} />

      {editing && (
        <KocPostEditor
          key={editing.post?.id ?? 'new'}
          post={editing.post}
          ownerName={snapshot?.me.name || user.displayName}
          onSaved={onSaved}
          onCancel={() => { setEditing(null); loadPosts() }}
        />
      )}

      <div role="tablist" aria-label={t('Trạng thái bài')} className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {tabs.map((item, index) => {
          const active = tab === item.id
          return (
            <button
              key={item.id}
              ref={(element) => { tabRefs.current[index] = element }}
              type="button"
              role="tab"
              id={`koc-tab-${item.id}`}
              aria-selected={active}
              aria-controls="koc-tab-panel"
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(item.id)}
              onKeyDown={(event) => onTabKey(event, index)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-sm font-bold transition ${active ? 'bg-ink text-white' : 'border border-black/10 bg-white text-ink/65 hover:bg-black/5'}`}
            >
              {item.label}
              <span className={`rounded-full px-1.5 text-[11px] ${active ? 'bg-white/20' : 'bg-black/[0.06]'}`}>{posts ? counts[item.id] : '…'}</span>
            </button>
          )
        })}
      </div>

      <section id="koc-tab-panel" role="tabpanel" aria-labelledby={`koc-tab-${tab}`}>
        {postsError ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {postsError}{' '}
            <button type="button" onClick={loadPosts} className="font-bold underline">{t('Thử lại')}</button>
          </div>
        ) : !posts ? (
          <div className="grid min-h-48 place-items-center text-ink/50" role="status" aria-label={t('Đang tải bài đăng')}>
            <Loader2 className="animate-spin" />
          </div>
        ) : (
          <>
            {visiblePosts.length > 0 && (
              <div className="grid gap-4 md:grid-cols-2">
                {visiblePosts.map((post) => (
                  <KocPostCard
                    key={post.id}
                    post={post}
                    highlighted={post.id === highlightId}
                    busy={busyId === post.id}
                    onZoom={setZoom}
                    onEdit={() => { setEditing({ post }); setNotice('') }}
                    onWithdraw={() => void withdraw(post)}
                    onPreview={() => setPreviewPost(post)}
                    onDelete={() => setDeleteTarget({ kind: 'koc', post })}
                    onStats={() => setStatsTarget({ id: post.id, title: post.title })}
                  />
                ))}
              </div>
            )}

            {showLegacy && legacyPosts.length > 0 && (
              <div className="mt-6">
                <h2 className="mb-1 font-display text-lg font-bold">{t('Bài đăng trước đây')}</h2>
                <p className="mb-3 text-xs text-ink/70">{t('Các bài này đăng trước khi có KOC Studio nên vẫn giữ nguyên. Bạn chỉ có thể xoá.')}</p>
                {legacyPosts.map((post) => (
                  <PostCard
                    key={post.id}
                    post={post}
                    me={user.id}
                    onZoom={setZoom}
                    onDelete={(id) => setDeleteTarget({ kind: 'legacy', id })}
                  />
                ))}
              </div>
            )}

            {showLegacy && snapshotError && (
              <p className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                {legacyCount ? t('Chưa tải được {0} bài đăng trước đây. ', legacyCount) : `${snapshotError} `}
                <button type="button" onClick={() => loadSnapshot(true)} className="font-bold underline">{t('Thử lại')}</button>
              </p>
            )}

            {visiblePosts.length === 0 && !(showLegacy && legacyPosts.length > 0) && (
              <div className="rounded-3xl border border-dashed border-black/10 bg-white/60 p-10 text-center text-sm text-ink/65">
                {emptyText[tab]}
              </div>
            )}
          </>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t('Xoá bài này?')}
        description={deleteTarget?.kind === 'koc' && deleteTarget.post.status === 'published'
          ? t('Bài sẽ biến mất khỏi trang của bạn và không khôi phục được.')
          : t('Bài và ảnh của bài sẽ bị xoá, không khôi phục được.')}
        isBusy={Boolean(busyId) && Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDelete()}
      />

      {statsTarget && <KocPostStatsDialog postId={statsTarget.id} title={statsTarget.title} onClose={closeStats} />}

      {previewPost && (
        <KocPostPreview data={previewFromPost(previewPost, snapshot?.me.name || user.displayName)} onClose={() => setPreviewPost(null)} />
      )}

      <ImageLightbox open={Boolean(zoom)} src={zoom ?? ''} alt={t('Ảnh bài KOC')} onClose={() => setZoom(null)} />
    </main>
  )
}

function KocPostCard({ post, highlighted, busy, onZoom, onEdit, onWithdraw, onPreview, onDelete, onStats }: {
  post: KocPost
  highlighted: boolean
  busy: boolean
  onZoom: (src: string) => void
  onEdit: () => void
  onWithdraw: () => void
  onPreview: () => void
  onDelete: () => void
  onStats: () => void
}) {
  const title = post.title.trim() || t('Chưa có tiêu đề')
  const similar = post.items.filter((item) => item.matchLevel === 'similar').length
  const editable = post.status === 'draft' || post.status === 'rejected'
  const meta = post.status === 'scheduled'
    ? t('Sẽ đăng lúc {0}', formatDateTime(post.scheduledAt))
    : post.status === 'published'
      ? t('Đăng lúc {0}', formatDateTime(post.publishedAt))
      : post.status === 'pending'
        ? t('Gửi duyệt lúc {0}', formatDateTime(post.submittedAt))
        : t('Sửa lần cuối {0}', formatDateTime(post.updatedAt))
  const button = 'flex items-center gap-1.5 rounded-full border border-black/10 px-3 py-1.5 text-xs font-bold transition hover:bg-black/5 disabled:opacity-50'

  return (
    <article
      id={`koc-post-${post.id}`}
      tabIndex={-1}
      aria-label={`${title}, ${statusLabel[post.status]}`}
      className={`flex flex-col overflow-hidden rounded-[24px] border bg-white shadow-sm outline-none ${highlighted ? 'border-sage-500 ring-2 ring-sage-300' : 'border-black/[0.07]'}`}
    >
      <div className="flex gap-3 p-3">
        <button type="button" onClick={() => onZoom(post.imageUrls[0])} aria-label={t('Phóng to ảnh bài {0}', title)} className="relative size-24 shrink-0 overflow-hidden rounded-2xl bg-sage-50">
          {post.imageUrls[0] && <img src={post.imageUrls[0]} alt="" loading="lazy" className="size-full object-cover" />}
          {post.imageUrls.length > 1 && <span className="absolute bottom-1 right-1 rounded-full bg-black/60 px-1.5 text-[11px] font-bold text-white">+{post.imageUrls.length - 1}</span>}
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${statusTone[post.status]}`}>{statusLabel[post.status]}</span>
            {post.status === 'scheduled' && <CalendarClock size={14} className="text-blue-700" aria-hidden="true" />}
          </div>
          <h3 className="mt-1 line-clamp-2 text-sm font-bold">{title}</h3>
          <p className="mt-0.5 text-xs text-ink/65">{meta}</p>
          <p className="mt-1 flex flex-wrap items-center gap-1 text-xs text-ink/70">
            <ShoppingBag size={12} aria-hidden="true" />{post.items.length}{' '}{t('món')}{similar ? t(' · {0} món tương tự', similar) : ''}
            {[...post.styleTags, ...post.occasionTags].slice(0, 3).map((tag) => <span key={tag} className="rounded-full bg-sage-50 px-1.5 text-sage-700">#{tagLabel(tag)}</span>)}
          </p>
        </div>
      </div>

      {post.status === 'rejected' && (
        <div className="mx-3 mb-3 rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700">
          <b>{t('Lý do bị từ chối:')}</b> {post.rejectionReason || t('Người duyệt chưa ghi lý do.')}
        </div>
      )}
      {post.status === 'draft' && post.rejectionReason && (
        <p className="mx-3 mb-3 text-xs text-ink/70">{t('Lần trước bị từ chối vì:')}{' '}{post.rejectionReason}</p>
      )}

      <div className="mt-auto flex flex-wrap gap-2 border-t border-black/[0.05] px-3 py-2.5">
        {editable && (
          <button type="button" onClick={onEdit} className={button} aria-label={t('Sửa bài {0}', title)}>
            <Pencil size={13} aria-hidden="true" />{t('Sửa')}</button>
        )}
        {post.status === 'pending' && (
          <button type="button" onClick={onWithdraw} disabled={busy} className={button} aria-label={t('Rút lại bài {0}', title)}>
            {busy ? <RotateCcw size={13} className="animate-spin" /> : <Undo2 size={13} aria-hidden="true" />}{t('Rút lại')}</button>
        )}
        <button type="button" onClick={onPreview} className={button} aria-label={t('Xem trước bài {0}', title)}>
          <Eye size={13} aria-hidden="true" />{t('Xem trước')}</button>
        {post.publishedAt && (
          <button type="button" onClick={onStats} className={button} aria-label={t('Xem số liệu bài {0}', title)}>
            <BarChart3 size={13} aria-hidden="true" />{t('Số liệu')}</button>
        )}
        <button type="button" onClick={onDelete} disabled={busy} className={`${button} ml-auto text-red-600 hover:bg-red-50`} aria-label={t('Xoá bài {0}', title)}>
          <Trash2 size={13} aria-hidden="true" />{t('Xoá')}</button>
      </div>
    </article>
  )
}
