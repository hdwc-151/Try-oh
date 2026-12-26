import { wardrobePhotoDraftLifetime } from '../../../shared/wardrobe/photo-intake'
import type { GarmentAttributes, GarmentCategory } from '../../../types/fitting-room'
import type { ExtractedGarmentCard } from './types'

/** Món tách được từ ảnh, lưu lại không kèm URL xem trước (URL tạo lại khi mở form). */
export type DraftExtractedItem = Omit<ExtractedGarmentCard, 'previewUrl'>

/** Phần đang làm dở của form thêm 1 món: giữ tới khi người dùng bấm lưu hoặc xoá. */
export type FormDraft = {
  name: string
  category: GarmentCategory
  frontProcessed: Blob | null
  backProcessed: Blob | null
  isFluxRegenerated: boolean
  aiAttributes: GarmentAttributes | null
  aiNames: { vi: string; en: string } | null
  extracted: DraftExtractedItem[]
  /** Lượt tách đang chạy ở máy chủ: mở lại form (kể cả sau khi tải lại trang) thì chờ tiếp lượt này. */
  pendingJob?: { id: string; category: GarmentCategory } | null
}

export type PhotoDraft = { front: File | null; back: File | null; form?: FormDraft }
type StoredDraft = PhotoDraft & { expiresAt: number }

const storeName = 'photos'

function openDrafts() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('fitsy-wardrobe-drafts', 1)
    request.onupgradeneeded = () => {
      request.result.createObjectStore(storeName).createIndex('expiresAt', 'expiresAt')
    }
    request.onerror = () => reject(request.error)
    request.onsuccess = () => resolve(request.result)
  })
}

async function draftTransaction<T>(read: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openDrafts()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, 'readwrite')
      const store = transaction.objectStore(storeName)
      const expiries = store.index('expiresAt').openKeyCursor(IDBKeyRange.upperBound(Date.now()))
      expiries.onsuccess = () => {
        const cursor = expiries.result
        if (!cursor) return
        store.delete(cursor.primaryKey)
        cursor.continue()
      }
      const pending = read(store)
      transaction.oncomplete = () => resolve(pending.result)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

export async function readPhotoDraft(key: string): Promise<PhotoDraft | null> {
  const draft: StoredDraft | undefined = await draftTransaction(store => store.get(key))
  return draft && draft.expiresAt > Date.now() ? draft : null
}

export async function writePhotoDraft(key: string, draft: PhotoDraft): Promise<void> {
  const form = draft.form
  const hasForm = Boolean(form && (form.name.trim() || form.frontProcessed || form.backProcessed || form.extracted.length || form.pendingJob))
  if (draft.front || draft.back || hasForm) {
    await draftTransaction(store => store.put({ ...draft, expiresAt: Date.now() + wardrobePhotoDraftLifetime }, key))
  } else {
    await draftTransaction(store => store.delete(key))
  }
}

/** Bản nháp tuỳ ý (vd. khung "Thêm tất cả") trong cùng kho, cùng thời hạn với bản nháp ảnh. */
export async function readDraft<T>(key: string): Promise<T | null> {
  const draft: (T & { expiresAt: number }) | undefined = await draftTransaction(store => store.get(key))
  return draft && draft.expiresAt > Date.now() ? draft : null
}

/** `null` xoá bản nháp. */
export async function writeDraft<T extends object>(key: string, value: T | null): Promise<void> {
  if (value) await draftTransaction(store => store.put({ ...value, expiresAt: Date.now() + wardrobePhotoDraftLifetime }, key))
  else await draftTransaction(store => store.delete(key))
}

/** Khoá bản nháp "Thêm tất cả" của một người dùng. */
export const outfitExtractDraftKey = (userId: string) => JSON.stringify([userId, 'outfit-extract'])

/** Còn lượt "Thêm tất cả" đang tách hoặc kết quả chưa thêm vào tủ. */
export const hasOutfitExtractDraft = async (userId: string): Promise<boolean> => {
  const draft = await readDraft<{ jobId: string | null; items: unknown[] | null }>(outfitExtractDraftKey(userId))
  return Boolean(draft && (draft.jobId || draft.items))
}

/** Xoá bản nháp của một tài khoản; bỏ trống `userId` thì xoá của mọi tài khoản đã dùng trình duyệt này. */
export async function clearDrafts(userId?: string): Promise<void> {
  // Khoá có dạng JSON.stringify([userId, form]).
  const prefix = userId && JSON.stringify([userId]).slice(0, -1) + ','
  await draftTransaction(store => prefix ? store.delete(IDBKeyRange.bound(prefix, prefix + '\uffff')) : store.clear())
    .catch(() => undefined)
}

/** Mọi giao dịch đều dọn bản hết hạn; gọi lúc mở app để không phải chờ người dùng mở lại form. */
export const purgeExpiredDrafts = (): Promise<void> => draftTransaction(store => store.count()).then(() => undefined, () => undefined)
