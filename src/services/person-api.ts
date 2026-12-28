import type { PersonImage, PersonImageHistoryItem } from '../types/fitting-room'
import { apiFetch, shareInflight } from './api-client'
import { accountHeaders } from './current-account'
import { tryOnApi } from './try-on-api'
import { t, tServer } from '../i18n'

type PersonImageResponse = { item: PersonImage | null }
type PersonImageHistoryResponse = { items: PersonImageHistoryItem[]; max: number }

const parseError = async (response: Response) => {
  try {
    const data = await response.json() as { message?: string }
    return tServer(data.message) ?? t('Yêu cầu không thành công.')
  } catch {
    return t('Yêu cầu không thành công.')
  }
}

export type UploadPersonImageInput = {
  file: File
  width: number
  height: number
  warnings: string[]
}

export const personApi = {
  async get(): Promise<PersonImage | null> {
    const response = await apiFetch('/api/person-image')
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as PersonImageResponse).item
  },

  /** Ảnh đang dùng kèm cảnh báo, sau khi máy chủ kiểm tra xong ảnh vừa tải lên. */
  async getChecked(): Promise<PersonImage | null> {
    const response = await apiFetch('/api/person-image/check', { cache: 'no-store' })
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as PersonImageResponse).item
  },

  async upload(input: UploadPersonImageInput): Promise<PersonImage> {
    const form = new FormData()
    form.set('personImage', input.file)
    form.set('width', String(input.width))
    form.set('height', String(input.height))
    form.set('warnings', JSON.stringify(input.warnings))
    const response = await apiFetch('/api/person-image', { method: 'POST', body: form, headers: accountHeaders() })
    if (!response.ok) throw new Error(await parseError(response))
    tryOnApi.clearCache()
    return response.json() as Promise<PersonImage>
  },

  listHistory: (): Promise<PersonImageHistoryItem[]> => shareInflight('/api/person-images', async () => {
    const response = await apiFetch('/api/person-images')
    if (!response.ok) throw new Error(await parseError(response))
    return ((await response.json()) as PersonImageHistoryResponse).items
  }),

  /** Dùng lại ảnh cũ; server đưa kết quả thử đồ của ảnh đó về ô hiện tại. */
  async activate(id: string): Promise<PersonImage> {
    const response = await apiFetch(`/api/person-images/${encodeURIComponent(id)}/activate`, { method: 'POST' })
    if (!response.ok) throw new Error(await parseError(response))
    tryOnApi.clearCache()
    return response.json() as Promise<PersonImage>
  },

  async deleteFromHistory(id: string): Promise<PersonImageHistoryItem[]> {
    const response = await apiFetch(`/api/person-images/${encodeURIComponent(id)}`, { method: 'DELETE' })
    if (!response.ok) throw new Error(await parseError(response))
    tryOnApi.clearCache()
    return ((await response.json()) as PersonImageHistoryResponse).items
  },

  async deletePersonImage(): Promise<void> {
    const response = await apiFetch('/api/person-image', { method: 'DELETE' })
    if (!response.ok) throw new Error(await parseError(response))
    tryOnApi.clearCache()
  },

  async deleteAllUserData(): Promise<void> {
    const response = await apiFetch('/api/user-data', { method: 'DELETE' })
    if (!response.ok) throw new Error(await parseError(response))
    tryOnApi.clearCache()
  },
}
