import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { clearDrafts, purgeExpiredDrafts, readDraft, writeDraft } from './photo-drafts'

/** jsdom không có IndexedDB: bản giả vừa đủ cho các thao tác của photo-drafts, chạy theo thứ tự gọi. */
type Range = { lower?: string; upper: string | number }
const records = new Map<string, { expiresAt: number }>()

function fakeStore() {
  const request = <T>(result: T) => ({ result })
  return {
    get: (key: string) => request(records.get(key)),
    put: (value: { expiresAt: number }, key: string) => { records.set(key, value); return request(key) },
    count: () => request(records.size),
    clear: () => { records.clear(); return request(undefined) },
    delete: (target: string | Range) => {
      for (const key of [...records.keys()]) {
        if (typeof target === 'string' ? key === target : key >= target.lower! && key <= target.upper) records.delete(key)
      }
      return request(undefined)
    },
    index: () => ({
      openKeyCursor: (range: Range) => {
        const expired = [...records].filter(([, value]) => value.expiresAt <= Number(range.upper)).map(([key]) => key)
        const cursor = { result: null as unknown, onsuccess: null as (() => void) | null }
        const step = () => {
          const primaryKey = expired.shift()
          cursor.result = primaryKey === undefined ? null : { primaryKey, continue: step }
          cursor.onsuccess?.()
        }
        queueMicrotask(step)
        return cursor
      },
    }),
  }
}

const database = {
  close: () => undefined,
  transaction: () => {
    const transaction = { objectStore: fakeStore, oncomplete: null as (() => void) | null }
    setTimeout(() => transaction.oncomplete?.())
    return transaction
  },
}

const keyOf = (userId: string, form: string) => JSON.stringify([userId, form])

beforeEach(async () => {
  records.clear()
  vi.stubGlobal('IDBKeyRange', {
    upperBound: (upper: number): Range => ({ upper }),
    bound: (lower: string, upper: string): Range => ({ lower, upper }),
  })
  vi.stubGlobal('indexedDB', {
    open: () => {
      const request = { result: database, onsuccess: null as (() => void) | null }
      queueMicrotask(() => request.onsuccess?.())
      return request
    },
  })
  for (const key of [keyOf('u1', 'upload-form'), keyOf('u1', 'outfit-extract'), keyOf('u10', 'upload-form')]) await writeDraft(key, { photo: key })
})
afterEach(() => vi.unstubAllGlobals())

it('removes every draft of the account that logs out and leaves other accounts alone', async () => {
  await clearDrafts('u1')
  expect([...records.keys()]).toEqual([keyOf('u10', 'upload-form')])
})

it('removes the drafts of all accounts when nobody is signed in', async () => {
  await clearDrafts()
  expect(records.size).toBe(0)
})

it('purges only expired drafts', async () => {
  records.get(keyOf('u1', 'upload-form'))!.expiresAt = Date.now() - 1
  await purgeExpiredDrafts()
  expect(records.has(keyOf('u1', 'upload-form'))).toBe(false)
  expect(await readDraft(keyOf('u1', 'outfit-extract'))).toMatchObject({ photo: keyOf('u1', 'outfit-extract') })
})

it('does not fail when the browser blocks IndexedDB', async () => {
  vi.stubGlobal('indexedDB', undefined)
  await expect(clearDrafts('u1')).resolves.toBeUndefined()
  await expect(purgeExpiredDrafts()).resolves.toBeUndefined()
})
