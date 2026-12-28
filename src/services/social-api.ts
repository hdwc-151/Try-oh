import type { SocialPerson, SocialProfileView, SocialSnapshot } from '../../server/social/types'
import { apiFetch, shareInflight } from './api-client'
import { accountHeaders } from './current-account'
import { t, tServer } from '../i18n'

const SNAPSHOT_TTL_MS = 5_000
let cachedSnapshot: SocialSnapshot | null = null
let snapshotExpiresAt = 0
let snapshotRequest: Promise<SocialSnapshot> | null = null
let snapshotEpoch = 0

const rememberSnapshot = (snapshot: SocialSnapshot) => {
  cachedSnapshot = snapshot
  snapshotExpiresAt = Date.now() + SNAPSHOT_TTL_MS
  return snapshot
}

export class SocialRequestError extends Error {
  constructor(message: string, readonly status: number) { super(message) }
}

async function request<T>(path: string, body?: Record<string, unknown>, expectedUserId?: string): Promise<T> {
  const response = await apiFetch('/api/social' + path, body ? { method: 'POST', headers: {'Content-Type':'application/json', ...accountHeaders(expectedUserId)}, body:JSON.stringify(body) } : { cache:'no-store' })
  const data = await response.json()
  if (!response.ok) throw new SocialRequestError(tServer(data.message) ?? t('Không thể kết nối.'), response.status)
  return data as T
}
export const socialApi = {
  clearCache: () => {
    snapshotEpoch += 1
    cachedSnapshot = null
    snapshotExpiresAt = 0
    snapshotRequest = null
  },
  snapshot: (options?: { force?: boolean }) => {
    if (!options?.force && cachedSnapshot && Date.now() < snapshotExpiresAt) {
      return Promise.resolve(cachedSnapshot)
    }
    if (snapshotRequest) return snapshotRequest
    const epoch = snapshotEpoch
    const pending = request<SocialSnapshot>('')
      .then((snapshot) => epoch === snapshotEpoch ? rememberSnapshot(snapshot) : snapshot)
    snapshotRequest = pending
    const clearPending = () => { if (snapshotRequest === pending) snapshotRequest = null }
    void pending.then(clearPending, clearPending)
    return pending
  },
  /** Ảnh đại diện của chính mình (header), không tải cả snapshot. */
  myAvatar: () => shareInflight('/api/social/avatar', () => request<{ avatar: string }>('/avatar').then((data) => data.avatar)),
  /** Chỉ danh sách thông báo, nhẹ hơn snapshot (chuông tải lại định kỳ). */
  notifications: () => shareInflight('/api/social/notifications', () => request<{ notifications: SocialSnapshot['notifications'] }>('/notifications').then((data) => data.notifications)),
  /** Đánh dấu đã đọc / xoá thông báo (bỏ trống id: tất cả), không tải lại snapshot. */
  updateNotifications: async (action: 'notification-read' | 'notification-delete', id?: string): Promise<void> => {
    socialApi.clearCache()
    await request<unknown>(`/${action}?view=notifications`, id ? { id } : {})
    socialApi.clearCache()
  },
  /** `expectedUserId`: tài khoản của việc này; bỏ trống thì là tài khoản tab đang hiển thị. */
  act: (action: string, body: Record<string, unknown>, expectedUserId?: string) => {
    const epoch = ++snapshotEpoch
    snapshotRequest = null
    return request<SocialSnapshot>('/'+action,body,expectedUserId)
      .then((snapshot) => epoch === snapshotEpoch ? rememberSnapshot(snapshot) : snapshot)
  },
  uploadAvatar: async (file: File) => {
    const epoch = snapshotEpoch
    const form = new FormData()
    form.set('avatar', file)
    const response = await apiFetch('/api/social/avatar', { method: 'POST', body: form, headers: accountHeaders() })
    const data = await response.json() as SocialSnapshot | { message?: string }
    if (!response.ok) throw new Error('message' in data && data.message ? t(data.message) : t('Không thể cập nhật ảnh đại diện.'))
    if (epoch !== snapshotEpoch) return data as SocialSnapshot
    snapshotEpoch += 1
    snapshotRequest = null
    return rememberSnapshot(data as SocialSnapshot)
  },
  publish: async (form: FormData, expectedUserId?: string) => {
    const epoch = ++snapshotEpoch
    snapshotRequest = null
    const response = await apiFetch('/api/social/publish', { method:'POST', body:form, headers:accountHeaders(expectedUserId) })
    const data = await response.json().catch(() => ({})) as SocialSnapshot | { message?: string }
    if (!response.ok) throw new SocialRequestError('message' in data && data.message ? t(data.message) : t('Không thể đăng outfit.'), response.status)
    return epoch === snapshotEpoch ? rememberSnapshot(data as SocialSnapshot) : data as SocialSnapshot
  },
  search: (q: string) => request<SocialPerson[]>('/search?q='+encodeURIComponent(q)),
  invite: (code: string) => request<SocialPerson>('/invite?code='+encodeURIComponent(code)),
  profile: (id: string) => request<SocialProfileView>('/profile/'+encodeURIComponent(id)),
}
