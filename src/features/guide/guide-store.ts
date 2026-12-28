import { create } from 'zustand'
import { readStoredValue, storageKeys, writeStoredValue } from '../../services/local-storage-keys'
import { parseSavedGuide, type GuideTaskId, type SavedGuide } from '../../shared/guide/tasks'

type GuideState = SavedGuide & {
  userId: string | null
  acked: string[]
  load: (userId: string) => void
  open: () => void
  minimize: () => void
  turnOff: () => void
  /** Đã xong hết: lần mở sau không hiện nữa, còn bây giờ vẫn hiện lời chúc cho tới khi đóng. */
  retire: () => void
  start: (id: GuideTaskId) => void
  stop: (status?: 'open' | 'minimized') => void
  ack: (stepId: string) => void
  complete: (id: GuideTaskId) => void
}

/** Thử đồ xong thì thu nhỏ bảng để không che ảnh vừa tạo. */
export const statusAfter = (id: GuideTaskId) => (id === 'try' ? 'minimized' as const : 'open' as const)

export const useGuideStore = create<GuideState>((set, get) => {
  const save = (next: Partial<GuideState>) => {
    set(next)
    const { userId, status, done, active } = get()
    if (userId && status !== 'none') writeStoredValue(storageKeys.guide(userId), JSON.stringify({ status, done, active }))
  }
  return {
    ...parseSavedGuide(null),
    userId: null,
    acked: [],
    load: (userId) => set({ userId, acked: [], ...parseSavedGuide(readStoredValue(storageKeys.guide(userId))) }),
    open: () => save({ status: 'open', active: null, acked: [] }),
    minimize: () => save({ status: 'minimized' }),
    turnOff: () => save({ status: 'off', active: null, acked: [] }),
    retire: () => {
      const { userId, done } = get()
      if (userId) writeStoredValue(storageKeys.guide(userId), JSON.stringify({ status: 'off', done, active: null }))
    },
    start: (id) => save({ status: 'minimized', active: id, acked: [] }),
    stop: (status = 'open') => save({ status, active: null, acked: [] }),
    ack: (stepId) => set({ acked: [...get().acked, stepId] }),
    complete: (id) => {
      const { done, active } = get()
      if (done.includes(id) && active !== id) return
      save({
        done: done.includes(id) ? done : [...done, id],
        ...(active === id ? { status: statusAfter(id), active: null, acked: [] } : {}),
      })
    },
  }
})
