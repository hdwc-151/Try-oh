import { wardrobePhotoDraftLifetime } from '../../../shared/wardrobe/photo-intake'

export type PhotoDraft = { front: File | null; back: File | null; pending: File[]; importKeys?: string[] }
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
  if (draft.front || draft.back || draft.pending.length) {
    await draftTransaction(store => store.put({ ...draft, expiresAt: Date.now() + wardrobePhotoDraftLifetime }, key))
  } else {
    await draftTransaction(store => store.delete(key))
  }
}
