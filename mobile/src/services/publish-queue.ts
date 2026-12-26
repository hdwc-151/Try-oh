import type { ImagePickerAsset } from 'expo-image-picker';
import { useSyncExternalStore } from 'react';

import { ApiError, apiRequest } from '@/services/api-client';
import { cacheStorage } from '@/services/cache-storage';
import { imageUploadFile } from '@/services/image-upload';
import type { SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';

type PublishContent = { kind: 'post' | 'poll' } & (
  /** Đăng ảnh hoặc bình chọn bằng ảnh tải lên. Ảnh đã thu nhỏ, nằm trong bộ nhớ tạm của app. */
  | { photos: ImagePickerAsset[]; fields: Record<string, string> }
  /** Bình chọn từ outfit đã lưu. */
  | { outfitPoll: Record<string, unknown> }
);
export type PublishJob = PublishContent & { id: string; userId: string; createdAt: number };
/** `network`: lỗi do mạng (kể cả khi hệ điều hành ngắt lượt tải lúc app chạy nền), mở lại app thì tự gửi tiếp. */
export type PublishEntry = { job: PublishJob; status: 'sending' | 'done' | 'failed'; error?: string; network?: boolean };

const LIFETIME_MS = 24 * 60 * 60_000;
const storageKey = (userId: string) => 'publish.' + userId;

/**
 * Hàng đợi đăng bài, như web (`src/features/social/publish-queue.ts`): nằm ngoài màn đăng nên đóng màn hay
 * chuyển tab không mất bài đang gửi. Máy chủ dùng mã của bài làm id, nên gửi lại không tạo ra bài thứ hai.
 */
let entries: PublishEntry[] = [];
let activeUserId: string | null = null;
let saving: Promise<unknown> = Promise.resolve();
const inFlight = new Set<string>();
const listeners = new Set<() => void>();
const publishedListeners = new Set<(snapshot: SocialSnapshot) => void>();

function setEntries(next: PublishEntry[]) {
  entries = next;
  listeners.forEach((listener) => listener());
  const userId = activeUserId;
  if (!userId) return;
  const pending = next.filter((entry) => entry.status !== 'done');
  saving = saving.then(() => pending.length
    ? cacheStorage.setItem(storageKey(userId), JSON.stringify(pending))
    : cacheStorage.removeItem(storageKey(userId))).catch(() => undefined);
}
const setEntry = (entry: PublishEntry) => setEntries(entries.some((item) => item.job.id === entry.job.id)
  ? entries.map((item) => item.job.id === entry.job.id ? entry : item)
  : [...entries, entry]);

/** UUID v4. Chỉ cần không trùng, không dùng làm khoá bí mật. */
const newId = () => 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
  const value = Math.floor(Math.random() * 16);
  return (char === 'x' ? value : (value & 3) | 8).toString(16);
});

function sendJob(job: PublishJob) {
  if ('outfitPoll' in job) {
    return apiRequest<SocialSnapshot>('/api/social/poll-create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...job.outfitPoll, clientId: job.id }),
      expectedUserId: job.userId,
    });
  }
  const form = new FormData();
  job.photos.forEach((photo, index) => form.append('images', imageUploadFile(photo, `outfit-${index + 1}.jpg`)));
  for (const [name, value] of Object.entries(job.fields)) form.append(name, value);
  form.append('kind', job.kind);
  form.append('clientId', job.id);
  return apiRequest<SocialSnapshot>('/api/social/publish', { method: 'POST', body: form, timeoutMs: 120_000, expectedUserId: job.userId });
}

async function send(job: PublishJob) {
  if (inFlight.has(job.id)) return;
  inFlight.add(job.id);
  setEntry({ job, status: 'sending' });
  try {
    const snapshot = await sendJob(job);
    if (activeUserId !== job.userId) return;
    setEntry({ job, status: 'done' });
    publishedListeners.forEach((listener) => listener(snapshot));
  } catch (cause) {
    if (activeUserId !== job.userId) return;
    // Mất kết nối giữa lúc tải ảnh thì api-client khuyên đổi ảnh; ở đây ảnh không sai, chỉ cần gửi lại.
    const dropped = cause instanceof ApiError && cause.code === 'upload_failed';
    setEntry({
      job,
      status: 'failed',
      error: dropped
        ? t('Kết nối tới máy chủ bị gián đoạn. Vui lòng thử lại.')
        : cause instanceof Error ? cause.message : t('Không thể đăng outfit.'),
      network: cause instanceof ApiError && cause.status === 0,
    });
  } finally {
    inFlight.delete(job.id);
  }
}

export function startPublishing(userId: string, content: PublishContent) {
  activeUserId = userId;
  void send({ ...content, id: newId(), userId, createdAt: Date.now() });
}

export function retryPublishing(id: string) {
  const entry = entries.find((item) => item.job.id === id);
  if (entry?.status === 'failed') void send(entry.job);
}

/** App trở lại màn hình: gửi tiếp những bài hỏng vì mạng. */
export function retryInterruptedPublishing() {
  for (const entry of entries) if (entry.status === 'failed' && entry.network) void send(entry.job);
}

export function dismissPublishing(id: string) {
  setEntries(entries.filter((entry) => entry.job.id !== id || entry.status === 'sending'));
}

/** Mở app: đăng tiếp bài đang gửi dở lúc app bị đóng; bài đã lỗi thì chờ người dùng bấm thử lại. */
export async function resumePublishing(userId: string) {
  activeUserId = userId;
  let stored: PublishEntry[] = [];
  try {
    stored = JSON.parse(await cacheStorage.getItem(storageKey(userId)) ?? '[]') as PublishEntry[];
  } catch { /* tệp hỏng thì coi như không có */ }
  if (activeUserId !== userId) return;
  const current = entries.filter((entry) => entry.job.userId === userId);
  const restored = stored.filter((entry) => Date.now() - entry.job.createdAt < LIFETIME_MS && !current.some((item) => item.job.id === entry.job.id));
  setEntries([...restored, ...current]);
  for (const entry of restored) if (entry.status === 'sending' || entry.network) void send(entry.job);
}

/** Đăng xuất: bỏ bài còn dở của tài khoản này khỏi máy. */
export async function clearPublishing(userId: string) {
  activeUserId = null;
  setEntries([]);
  await saving;
  await cacheStorage.removeItem(storageKey(userId));
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const usePublishEntries = () => useSyncExternalStore(subscribe, () => entries, () => entries);

export function onPublished(listener: (snapshot: SocialSnapshot) => void) {
  publishedListeners.add(listener);
  return () => { publishedListeners.delete(listener); };
}
