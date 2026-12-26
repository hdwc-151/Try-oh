import { useEffect, useRef, useSyncExternalStore } from 'react'
import type { SocialSnapshot } from '../../../server/social/types'
import { t } from '../../i18n'
import { shrinkPhoto } from '../../lib/shrink-photo'
import { SocialRequestError, socialApi } from '../../services/social-api'
import { publishStorage } from './publish-storage'

type PublishContent = { kind: 'post' | 'poll' } & (
  /** Đăng ảnh hoặc bình chọn bằng ảnh tải lên: các trường của form gửi tới /publish. */
  | { files: File[]; fields: Record<string, string> }
  /** Bình chọn từ outfit đã lưu: nội dung gửi tới /poll-create. */
  | { outfitPoll: Record<string, unknown> }
)
export type PublishJob = PublishContent & { id: string; userId: string; createdAt: number }
export type PublishEntry = { job: PublishJob; status: 'sending' | 'done' | 'failed'; error?: string }

/**
 * Hàng đợi đăng bài, nằm ngoài React nên chuyển trang trong app không làm mất bài đang gửi. Mỗi bài có mã tạo sẵn
 * và máy chủ dùng mã đó làm id, nên gửi lại (thử lại, tải lại trang) không tạo ra bài thứ hai.
 */
let entries: PublishEntry[] = []
let activeUserId: string | null = null
const listeners = new Set<() => void>()
const publishedListeners = new Set<(snapshot: SocialSnapshot) => void>()

const setEntries = (next: PublishEntry[]) => { entries = next; listeners.forEach(listener => listener()) }
const setEntry = (entry: PublishEntry) => setEntries(entries.some(item => item.job.id === entry.job.id)
  ? entries.map(item => item.job.id === entry.job.id ? entry : item)
  : [...entries, entry])

/** `crypto.randomUUID` chỉ có trên https và localhost. */
const newId = () => crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, digit =>
  (Number(digit) ^ crypto.getRandomValues(new Uint8Array(1))[0]! & 15 >> Number(digit) / 4).toString(16))

/** Hai tab cùng mở: chỉ một tab gửi. Tab đang gửi đóng hay tải lại thì khoá tự nhả. */
async function withLock(id: string, action: () => Promise<void>) {
  if (!navigator.locks) return action()
  await navigator.locks.request('fitsy-publish-' + id, { ifAvailable: true }, lock => lock ? action() : undefined)
}

/** Cookie không còn là của tài khoản này: đã đăng xuất hoặc đổi tài khoản ở tab khác. */
const isSessionLost = (cause: unknown) => cause instanceof SocialRequestError
  && (cause.status === 401 || cause.status === 409 && cause.message === t('Tài khoản đã thay đổi. Tải lại trang để tiếp tục.'))

async function sendJob(job: PublishJob): Promise<SocialSnapshot> {
  if ('outfitPoll' in job) return socialApi.act('poll-create', { ...job.outfitPoll, clientId: job.id }, job.userId)
  const form = new FormData()
  for (const file of job.files) form.append('images', await shrinkPhoto(file))
  for (const [name, value] of Object.entries(job.fields)) form.set(name, value)
  form.set('kind', job.kind)
  form.set('clientId', job.id)
  return socialApi.publish(form, job.userId)
}

const send = (job: PublishJob) => withLock(job.id, async () => {
  if (activeUserId !== job.userId) return
  setEntry({ job, status: 'sending' })
  await publishStorage.save(job)
  try {
    const snapshot = await sendJob(job)
    await publishStorage.remove(job.id)
    if (activeUserId !== job.userId) return
    setEntry({ job, status: 'done' })
    publishedListeners.forEach(listener => listener(snapshot))
  } catch (cause) {
    // Đã đăng xuất trong lúc gửi: không cất lại ảnh vào trình duyệt.
    if (activeUserId !== job.userId) {
      await publishStorage.remove(job.id)
      return
    }
    // Trình duyệt báo mất kết nối bằng TypeError, câu chữ tiếng Anh.
    const error = cause instanceof Error && !(cause instanceof TypeError) ? cause.message : t('Kết nối tới máy chủ bị gián đoạn. Vui lòng thử lại.')
    if (isSessionLost(cause)) await publishStorage.remove(job.id)
    else await publishStorage.save({ ...job, failed: error })
    if (activeUserId === job.userId) setEntry({ job, status: 'failed', error })
    else await publishStorage.remove(job.id)
  }
})

export function startPublishing(userId: string, content: PublishContent) {
  activeUserId = userId
  void send({ ...content, id: newId(), userId, createdAt: Date.now() })
}

export function retryPublishing(id: string) {
  const entry = entries.find(item => item.job.id === id)
  if (entry?.status === 'failed') void send(entry.job)
}

export function dismissPublishing(id: string) {
  const entry = entries.find(item => item.job.id === id)
  if (!entry || entry.status === 'sending') return
  setEntries(entries.filter(item => item !== entry))
  if (entry.status === 'failed') void publishStorage.remove(id)
}

/** Mở app: đăng tiếp những bài đang gửi dở lúc trang bị tải lại; bài đã lỗi thì chờ người dùng bấm thử lại. */
export async function resumePublishing(userId: string) {
  activeUserId = userId
  setEntries(entries.filter(entry => entry.job.userId === userId))
  for (const { failed, ...job } of await publishStorage.list(userId)) {
    if (activeUserId !== userId) return
    if (entries.some(entry => entry.job.id === job.id)) continue
    if (failed) setEntry({ job, status: 'failed', error: failed })
    else void send(job)
  }
}

/** Đăng xuất: bỏ bài còn dở của tài khoản này khỏi máy; bỏ trống `userId` thì bỏ bài của mọi tài khoản. */
export async function clearPublishing(userId?: string) {
  activeUserId = null
  setEntries([])
  if (!userId) return publishStorage.clear()
  for (const job of await publishStorage.list(userId)) await publishStorage.remove(job.id)
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }
export const usePublishEntries = () => useSyncExternalStore(subscribe, () => entries)

/** Nhận dữ liệu bảng tin mới ngay khi một bài đăng xong. */
export function useOnPublished(onPublished: (snapshot: SocialSnapshot) => void) {
  const latest = useRef(onPublished)
  useEffect(() => { latest.current = onPublished })
  useEffect(() => {
    const listener = (snapshot: SocialSnapshot) => latest.current(snapshot)
    publishedListeners.add(listener)
    return () => { publishedListeners.delete(listener) }
  }, [])
}
