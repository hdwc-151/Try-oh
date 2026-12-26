// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { UploadBusyError, UploadGate } from './upload-gate.js'

const gate = (limits: Partial<ConstructorParameters<typeof UploadGate>[0]> = {}) =>
  new UploadGate({ totalBytes: 100, userBytes: 40, maxWaiting: 3, maxUserWaiting: 2, waitMs: 1_000, ...limits })
const open = new AbortController().signal

describe('UploadGate', () => {
  afterEach(() => vi.useRealTimers())

  it('một người dùng hết phần của mình thì chờ, người khác vẫn vào', async () => {
    const uploads = gate()
    const first = await uploads.acquire('a', 40, open)
    let entered = false
    const second = uploads.acquire('a', 10, open).then((lease) => { entered = true; return lease })
    await uploads.acquire('b', 40, open)
    expect(entered).toBe(false)
    first.release()
    first.release()
    await second
    expect(entered).toBe(true)
  })

  it('biết dung lượng thật thì trả phần dư cho người đang chờ', async () => {
    const uploads = gate()
    const first = await uploads.acquire('a', 40, open)
    const second = uploads.acquire('a', 30, open)
    first.shrink(5)
    await expect(second).resolves.toBeDefined()
  })

  it('lượt lớn hơn hạn mức vẫn được nhận khi không có lượt nào khác', async () => {
    await expect(gate().acquire('a', 500, open)).resolves.toBeDefined()
  })

  it('từ chối khi hàng chờ đầy, phân biệt do một người hay do cả máy chủ', async () => {
    const uploads = gate()
    await uploads.acquire('a', 40, open)
    await uploads.acquire('b', 40, open)
    const waiting = [uploads.acquire('a', 40, open), uploads.acquire('a', 40, open)]
    await expect(uploads.acquire('a', 40, open)).rejects.toMatchObject({ scope: 'user' })
    waiting.push(uploads.acquire('c', 40, open))
    await expect(uploads.acquire('d', 40, open)).rejects.toMatchObject({ scope: 'server' })
    for (const job of waiting) job.catch(() => undefined)
  })

  it('hết giờ chờ hoặc client ngắt thì rời hàng và không giữ chỗ', async () => {
    vi.useFakeTimers()
    const uploads = gate()
    const first = await uploads.acquire('a', 40, open)
    const late = expect(uploads.acquire('a', 40, open)).rejects.toBeInstanceOf(UploadBusyError)
    await vi.advanceTimersByTimeAsync(1_000)
    await late
    const client = new AbortController()
    const left = expect(uploads.acquire('a', 40, client.signal)).rejects.toBeInstanceOf(UploadBusyError)
    client.abort()
    await left
    first.release()
    await expect(uploads.acquire('a', 40, open)).resolves.toBeDefined()
  })
})
