import { useCallback, useEffect, useRef, useState } from 'react'
import type { SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { useOnPublished, usePublishEntries } from '../social/publish-queue'
import { GuideBoard, GuideFinished, GuidePaused, GuidePill } from './GuideBoard'
import { GuideCoach, type AnchorRect } from './GuideCoach'
import { statusAfter, useGuideStore } from './guide-store'
import { findAlert, findAnchor, pickStep, type GuideCounts, type GuideStep, type GuideTask, type GuideTaskId } from './guide-tasks'

/** Chờ màn hình ổn định rồi mới đổi ô, để chuyển trang hay mở hộp thoại không làm ô nhấp nháy. */
const STEP_SETTLE_MS = 150
const PAUSE_AFTER_MS = 700

type CoachView = { step: GuideStep; anchor: HTMLElement; rect: AnchorRect; alert: string | null } | 'paused' | null

const sameView = (a: CoachView, b: CoachView) => {
  if (a === b) return true
  if (!a || !b || a === 'paused' || b === 'paused') return false
  return a.step.id === b.step.id && a.anchor === b.anchor && a.alert === b.alert
    && a.rect.top === b.rect.top && a.rect.left === b.rect.left && a.rect.width === b.rect.width && a.rect.height === b.rect.height
}

function useCoachView(task: GuideTask | null, acked: string[]): CoachView {
  const [view, setView] = useState<CoachView>(null)
  useEffect(() => {
    if (!task) return
    let frame = 0
    let shown: CoachView = null
    let candidate: string | null = null
    let since = performance.now()
    const show = (next: CoachView) => {
      if (sameView(shown, next)) return
      shown = next
      setView(next)
    }
    const tick = () => {
      const step = pickStep(task.steps, (id) => findAnchor(id) !== null, acked)
      const now = performance.now()
      if ((step?.id ?? null) !== candidate) {
        candidate = step?.id ?? null
        since = now
      }
      const anchor = step && findAnchor(step.id)
      if (now - since < (anchor ? STEP_SETTLE_MS : PAUSE_AFTER_MS)) show(null)
      else if (!step || !anchor) show('paused')
      else {
        const { top, left, width, height } = anchor.getBoundingClientRect()
        show({ step, anchor, rect: { top, left, width, height }, alert: findAlert() })
      }
      frame = requestAnimationFrame(tick)
    }
    tick()
    return () => {
      cancelAnimationFrame(frame)
      setView(null)
    }
  }, [task, acked])
  return view
}

type GuideLayerProps = {
  tasks: GuideTask[]
  counts: GuideCounts
  hasTryOn: boolean
  isGenerating?: boolean
  /** Chuyển tới trang bắt đầu của việc. `anotherOutfit`: bỏ các món đang chọn để phối một bộ khác. */
  onStart: (id: GuideTaskId, anotherOutfit?: boolean) => void
}

export function GuideLayer({ tasks, counts, hasTryOn, isGenerating = false, onStart }: GuideLayerProps) {
  const { status, done, active, acked, open, minimize, turnOff, retire, start, stop, ack, complete } = useGuideStore()
  const enabled = status === 'open' || status === 'minimized'
  const entries = usePublishEntries()

  const addDone = (counts.garments ?? 0) > 0
  const isDone = (id: GuideTaskId) => done.includes(id) || (id === 'add' && addDone) || (id === 'try' && hasTryOn)

  // Việc đã xong thì không gọi complete lần nữa, nếu không "Xem lại" sẽ dừng ngay khi vừa bắt đầu.
  const finish = useCallback((id: GuideTaskId) => {
    if (!useGuideStore.getState().done.includes(id)) complete(id)
  }, [complete])
  useEffect(() => { if (enabled && addDone) finish('add') }, [enabled, addDone, finish])
  useEffect(() => { if (enabled && hasTryOn) finish('try') }, [enabled, hasTryOn, finish])

  const markSocial = useCallback((snapshot: SocialSnapshot) => {
    if (snapshot.posts.some((post) => post.owner.id === snapshot.me.id)) finish('post')
    if (snapshot.polls.some((poll) => poll.owner.id === snapshot.me.id)) finish('poll')
  }, [finish])
  useOnPublished((snapshot) => { if (enabled) markSocial(snapshot) })

  const needsSocial = tasks.some((task) => (task.id === 'post' || task.id === 'poll') && !done.includes(task.id))
  const [socialChecked, setSocialChecked] = useState(!needsSocial)
  useEffect(() => {
    if (!enabled || socialChecked) return
    let current = true
    socialApi.snapshot()
      .then((snapshot) => { if (current) markSocial(snapshot) })
      .catch(() => undefined)
      .finally(() => { if (current) setSocialChecked(true) })
    return () => { current = false }
  }, [enabled, socialChecked, markSocial])

  // Chỉ chúc mừng khi việc cuối được làm xong lúc bảng đang chạy, không phải khi mở lại bảng đã tích đủ.
  const allDone = tasks.every((task) => isDone(task.id))
  const wasAllDone = useRef<boolean | null>(null)
  const [finished, setFinished] = useState(false)
  const loaded = counts.garments !== null && counts.outfits !== null && socialChecked
  useEffect(() => {
    if (!enabled || !loaded) return
    if (wasAllDone.current === false && allDone) {
      setFinished(true)
      retire()
    }
    wasAllDone.current = allDone
  }, [enabled, loaded, allDone, retire])

  const task = enabled ? tasks.find((item) => item.id === active) ?? null : null
  // Đang gửi bài hoặc bình chọn: PublishStatus đã báo (kèm nút Thử lại), không chỉ lại vào nút mở khung.
  const publishing = (active === 'post' || active === 'poll') && entries.some((entry) => entry.status !== 'done' && entry.job.kind === active)
  const view = useCoachView(publishing ? null : task, acked)

  const replaying = task !== null && done.includes(task.id)
  const lastAnchor = view && view !== 'paused' && view.step === task?.steps[task.steps.length - 1] ? view.anchor : null
  useEffect(() => {
    if (!replaying || !lastAnchor) return
    const finishReplay = () => stop(active ? statusAfter(active) : 'open')
    lastAnchor.addEventListener('click', finishReplay)
    return () => lastAnchor.removeEventListener('click', finishReplay)
  }, [replaying, lastAnchor, stop, active])

  if (!enabled) return null

  if (task && view && view !== 'paused') {
    return <GuideCoach step={view.step} anchor={view.anchor} rect={view.rect} alert={view.alert} onAck={() => ack(view.step.id)} onSkip={() => stop()} />
  }
  if (task && (publishing || !view || (isGenerating && active === 'try'))) return null

  return (
    // Dưới hộp thoại thấp nhất của app (z-50). Màn hẹp hơn md thì nhường chỗ cho PublishStatus ở cùng mép dưới.
    <div className={'fixed inset-x-3 z-[45] sm:left-6 sm:right-auto sm:max-w-[22rem] lg:bottom-6 lg:left-[92px] '
      + (entries.length ? 'bottom-[calc(10.75rem+env(safe-area-inset-bottom))] md:bottom-[calc(5.75rem+env(safe-area-inset-bottom))] ' : 'bottom-[calc(5.75rem+env(safe-area-inset-bottom))] ')
      + (finished || status === 'open' ? 'sm:w-[22rem]' : '')}>
      {task ? <GuidePaused title={task.title} onResume={() => onStart(task.id)} onStop={() => stop()} />
        : finished ? <GuideFinished onClose={() => { setFinished(false); turnOff() }} />
        : status === 'open' ? (
          <GuideBoard tasks={tasks} counts={counts} isDone={isDone} onStart={(id, anotherOutfit) => { start(id); onStart(id, anotherOutfit) }} onMinimize={minimize} onTurnOff={turnOff} />
        ) : <GuidePill done={tasks.filter((item) => isDone(item.id)).length} total={tasks.length} onOpen={open} />}
    </div>
  )
}
