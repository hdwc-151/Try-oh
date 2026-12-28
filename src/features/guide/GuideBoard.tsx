import { Check, ListChecks, LockKeyhole, PartyPopper, X } from 'lucide-react'
import { t } from '../../i18n'
import { lockReason, type GuideCounts, type GuideTask, type GuideTaskId } from './guide-tasks'

type GuideBoardProps = {
  tasks: GuideTask[]
  counts: GuideCounts
  isDone: (id: GuideTaskId) => boolean
  onStart: (id: GuideTaskId, anotherOutfit?: boolean) => void
  onMinimize: () => void
  onTurnOff: () => void
}

const primaryButton = 'min-h-9 shrink-0 rounded-full bg-ink px-3.5 text-xs font-bold text-canvas transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500'
const quietButton = 'min-h-9 rounded-full px-3 text-xs font-semibold text-ink/70 transition hover:bg-black/[0.05] hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 dark:hover:bg-white/10'
const panel = 'rounded-[22px] border border-black/10 bg-panel text-ink shadow-[0_16px_40px_rgba(23,33,29,0.18)] dark:border-white/10'

export function GuideBoard({ tasks, counts, isDone, onStart, onMinimize, onTurnOff }: GuideBoardProps) {
  const doneCount = tasks.filter((task) => isDone(task.id)).length
  const needsSecondOutfit = counts.outfits === 1 && tasks.some((task) => task.id === 'try')
  return (
    <section aria-label={t('Bắt đầu với Fitsy')} className={panel + ' max-h-[70dvh] overflow-y-auto p-4'}>
      <header className="flex items-center gap-2">
        <h2 className="min-w-0 flex-1 font-display text-base font-bold">{t('Bắt đầu với Fitsy')}</h2>
        <span className="text-xs font-bold text-ink/65">{doneCount}/{tasks.length}</span>
      </header>
      <ul className="mt-3 divide-y divide-black/[0.06] dark:divide-white/10">
        {tasks.map(({ id, title }) => {
          const done = isDone(id)
          const reason = lockReason(id, counts)
          return (
            <li key={id} className="flex min-h-12 items-center gap-3 py-1.5">
              <span className={'grid size-6 shrink-0 place-items-center rounded-full ' + (done ? 'bg-sage-700 text-white' : 'border border-black/15 text-ink/50 dark:border-white/20')}>
                {done ? <Check size={14} aria-label={t('Đã xong')} /> : reason ? <LockKeyhole size={11} aria-hidden="true" /> : null}
              </span>
              <span className="min-w-0 flex-1">
                <span className={'block text-sm font-semibold ' + (done || reason ? 'text-ink/65' : 'text-ink')}>{title}</span>
                {!done && reason && <span className="block text-xs text-ink/65">{reason}</span>}
              </span>
              {id === 'poll' && !done && needsSecondOutfit && (
                <button type="button" onClick={() => onStart('try', true)} className={primaryButton}>{t('Thử thêm bộ')}</button>
              )}
              {!reason && (
                <button
                  type="button"
                  onClick={() => onStart(id)}
                  aria-label={(done ? t('Xem lại') : t('Bắt đầu')) + ': ' + title}
                  className={done ? quietButton : primaryButton}
                >
                  {done ? t('Xem lại') : t('Bắt đầu')}
                </button>
              )}
            </li>
          )
        })}
      </ul>
      <footer className="mt-2 flex items-center justify-between">
        <button type="button" onClick={onTurnOff} className={quietButton}>{t('Tắt hướng dẫn')}</button>
        <button type="button" onClick={onMinimize} className={quietButton}>{t('Để sau')}</button>
      </footer>
    </section>
  )
}

export function GuideFinished({ onClose }: { onClose: () => void }) {
  return (
    <div role="status" className={panel + ' flex items-center gap-3 p-4'}>
      <PartyPopper size={20} aria-hidden="true" className="shrink-0 text-sage-700" />
      <p className="min-w-0 flex-1 text-sm font-semibold">{t('Bạn đã thử hết các tính năng chính!')}</p>
      <button type="button" onClick={onClose} className={primaryButton}>{t('Đóng')}</button>
    </div>
  )
}

export function GuidePill({ done, total, onOpen }: { done: number; total: number; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={panel + ' inline-flex min-h-11 items-center gap-2 !rounded-full px-4 text-xs font-bold transition hover:opacity-85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500'}>
      <ListChecks size={15} aria-hidden="true" />{t('Bắt đầu {0}/{1}', done, total)}
    </button>
  )
}

/** Người dùng đang ở màn hình không có nút nào của việc đang hướng dẫn. */
export function GuidePaused({ title, onResume, onStop }: { title: string; onResume: () => void; onStop: () => void }) {
  return (
    <div className={panel + ' flex items-center gap-2 p-2.5 pl-4'}>
      <p className="min-w-0 flex-1 text-xs font-semibold">{t('Đang hướng dẫn: {0}', title)}</p>
      <button type="button" onClick={onResume} className={primaryButton}>{t('Tiếp tục')}</button>
      <button type="button" onClick={onStop} aria-label={t('Dừng')} title={t('Dừng')} className="grid size-9 shrink-0 place-items-center rounded-full text-ink/60 transition hover:bg-black/[0.05] dark:hover:bg-white/10"><X size={16} aria-hidden="true" /></button>
    </div>
  )
}
