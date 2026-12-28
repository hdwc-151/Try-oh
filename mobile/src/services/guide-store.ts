import { useSyncExternalStore } from 'react';

import { authStorage } from '@/services/auth-storage';
import { parseSavedGuide, type GuideTaskId, type SavedGuide } from '../../../src/shared/guide/tasks';

type GuideState = SavedGuide & {
  /** Tài khoản của trạng thái đang giữ; null khi chưa đọc xong bộ nhớ máy. */
  userId: string | null;
  acked: string[];
  /** Việc vừa làm xong, để hiện thẻ báo nhỏ. */
  justDone: GuideTaskId | null;
  /** Vừa làm xong việc cuối: hiện lời chúc cho tới khi đóng. */
  finished: boolean;
  /** Số thanh thao tác đang nằm ở đáy màn: nút thu nhỏ nhường chỗ. */
  quiet: number;
};

const storageKey = (userId: string) => 'fitsy.guide.' + userId;
let state: GuideState = { ...parseSavedGuide(null), userId: null, acked: [], justDone: null, finished: false, quiet: 0 };
let loading: string | null = null;
let saving: Promise<unknown> = Promise.resolve();
const listeners = new Set<() => void>();

const set = (next: Partial<GuideState>) => {
  state = { ...state, ...next };
  listeners.forEach((listener) => listener());
};
const write = (value: SavedGuide) => {
  const { userId } = state;
  if (!userId || value.status === 'none') return;
  // Ghi lần lượt để lần ghi sau không bị lần trước đè lên.
  saving = saving.then(() => authStorage.setItem(storageKey(userId), JSON.stringify(value))).catch(() => undefined);
};
const save = (next: Partial<GuideState>) => {
  set(next);
  write({ status: state.status, done: state.done, active: state.active });
};

/** Bảng việc "Bắt đầu với Fitsy" trên app, nhớ theo tài khoản trên máy này. */
export const guide = {
  load: async (userId: string) => {
    if (state.userId === userId || loading === userId) return;
    loading = userId;
    set({ ...parseSavedGuide(null), userId: null, acked: [], justDone: null, finished: false });
    const raw = await saving.then(() => authStorage.getItem(storageKey(userId))).catch(() => null);
    if (loading !== userId) return;
    loading = null;
    set({ ...parseSavedGuide(raw), userId });
  },
  open: () => save({ status: 'open', active: null, acked: [], justDone: null }),
  minimize: () => save({ status: 'minimized', justDone: null }),
  turnOff: () => save({ status: 'off', active: null, acked: [], justDone: null, finished: false }),
  /** Đã xong hết: lần mở app sau không hiện nữa, còn bây giờ vẫn hiện lời chúc cho tới khi đóng. */
  retire: () => {
    set({ finished: true });
    write({ status: 'off', done: state.done, active: null });
  },
  start: (id: GuideTaskId) => save({ status: 'minimized', active: id, acked: [], justDone: null }),
  /** Về nút thu nhỏ, không bật lại bảng: người dùng có thể đang ở màn mở đè, nơi không mở thêm tấm trượt được. */
  stop: () => save({ status: 'minimized', active: null, acked: [] }),
  ack: (stepId: string) => set({ acked: [...state.acked, stepId] }),
  complete: (id: GuideTaskId) => {
    const { done, active } = state;
    if (done.includes(id) && active !== id) return;
    save({
      done: done.includes(id) ? done : [...done, id],
      ...(active === id ? { active: null, acked: [], justDone: id } : {}),
    });
  },
  dismissDone: () => set({ justDone: null }),
  quiet: () => {
    set({ quiet: state.quiet + 1 });
    return () => set({ quiet: state.quiet - 1 });
  },
};

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getSnapshot = () => state;
export const useGuide = () => useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
