import type { PublishJob } from './publish-queue'

/** Bài đang đăng dở, giữ cả ảnh trong trình duyệt để tải lại trang vẫn đăng tiếp được. */
export type StoredJob = PublishJob & { failed?: string }

const STORE = 'jobs'
const LIFETIME_MS = 24 * 60 * 60_000

const open = () => new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('fitsy-publish', 1)
  request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: 'id' }) }
  request.onerror = () => reject(request.error)
  request.onsuccess = () => resolve(request.result)
})

async function run<T>(action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await open()
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite')
      const request = action(transaction.objectStore(STORE))
      transaction.oncomplete = () => resolve(request.result)
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
  } finally {
    database.close()
  }
}

/** Trình duyệt chặn IndexedDB (chế độ ẩn danh, hết chỗ) thì vẫn đăng được, chỉ không đăng tiếp sau khi tải lại. */
export const publishStorage = {
  save: (job: StoredJob) => run(store => store.put(job)).then(() => undefined, () => undefined),
  remove: (id: string) => run(store => store.delete(id)).then(() => undefined, () => undefined),
  clear: () => run(store => store.clear()).then(() => undefined, () => undefined),
  async list(userId: string): Promise<StoredJob[]> {
    const jobs = await run(store => store.getAll() as IDBRequest<StoredJob[]>).catch(() => [])
    const expired = jobs.filter(job => Date.now() - job.createdAt > LIFETIME_MS)
    await Promise.all(expired.map(job => publishStorage.remove(job.id)))
    return jobs.filter(job => job.userId === userId && !expired.includes(job)).sort((a, b) => a.createdAt - b.createdAt)
  },
}
