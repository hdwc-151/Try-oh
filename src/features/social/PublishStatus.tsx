import { useEffect } from 'react'
import { AlertCircle, BarChart3, Check, ImageIcon, LoaderCircle, X } from 'lucide-react'
import { t } from '../../i18n'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { dismissPublishing, resumePublishing, retryPublishing, usePublishEntries, type PublishEntry } from './publish-queue'

const DONE_VISIBLE_MS = 6_000

/** Thẻ trạng thái bài đang đăng, hiện ở mọi trang của app. `onView`: mở Bảng tin (không truyền khi đang ở đó). */
export function PublishStatus({ userId, onView }: { userId: string; onView?: () => void }) {
  const entries = usePublishEntries()
  useEffect(() => { void resumePublishing(userId) }, [userId])
  if (!entries.length) return null
  return (
    <div className="fixed inset-x-3 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-[75] space-y-2 sm:left-auto sm:right-6 sm:w-[22rem] lg:bottom-6">
      {entries.map(entry => <PublishCard key={entry.job.id} entry={entry} onView={onView} />)}
    </div>
  )
}

function PublishCard({ entry, onView }: { entry: PublishEntry; onView?: () => void }) {
  const { job, status, error } = entry
  const poll = job.kind === 'poll'
  const preview = useObjectUrl('files' in job ? job.files[0] ?? null : null)
  useEffect(() => {
    if (status !== 'done') return
    const timer = window.setTimeout(() => dismissPublishing(job.id), DONE_VISIBLE_MS)
    return () => window.clearTimeout(timer)
  }, [status, job.id])

  const title = status === 'sending'
    ? poll ? t('Đang tạo bình chọn…') : t('Đang đăng bài…')
    : status === 'done'
      ? poll ? t('Đã tạo bình chọn') : t('Đã đăng bài')
      : poll ? t('Chưa tạo được bình chọn') : t('Chưa đăng được bài')
  const Icon = status === 'sending' ? LoaderCircle : status === 'done' ? Check : AlertCircle
  return (
    <div role={status === 'failed' ? 'alert' : 'status'} className="flex items-center gap-3 rounded-2xl border border-black/10 bg-panel p-3 text-ink shadow-[0_16px_40px_rgba(23,33,29,0.18)]">
      <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-xl bg-sage-50 text-sage-700">
        {preview ? <img src={preview} alt="" className="size-full object-cover" /> : poll ? <BarChart3 size={18} /> : <ImageIcon size={18} />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-bold">
          <Icon size={15} aria-hidden="true" className={status === 'sending' ? 'shrink-0 animate-spin' : status === 'done' ? 'shrink-0 text-emerald-600' : 'shrink-0 text-red-600'} />
          {title}
        </p>
        {status !== 'done' && <p className="mt-0.5 text-xs leading-5 text-ink/70">{status === 'failed' ? error : t('Bạn cứ dùng Fitsy tiếp, xong sẽ báo ở đây.')}</p>}
      </div>
      {status === 'done' && onView && <button type="button" onClick={() => { dismissPublishing(job.id); onView() }} className="min-h-9 shrink-0 rounded-full bg-ink px-3.5 text-xs font-bold text-white">{t('Xem')}</button>}
      {status === 'failed' && <button type="button" onClick={() => retryPublishing(job.id)} className="min-h-9 shrink-0 rounded-full bg-ink px-3.5 text-xs font-bold text-white">{t('Thử lại')}</button>}
      {status !== 'sending' && <button type="button" onClick={() => dismissPublishing(job.id)} aria-label={status === 'failed' ? t('Bỏ bài này') : t('Đóng')} className="grid size-9 shrink-0 place-items-center rounded-full text-ink/60 hover:bg-black/[0.05]"><X size={16} /></button>}
    </div>
  )
}
