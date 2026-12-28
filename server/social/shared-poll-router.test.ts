// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImageStorage } from '../storage/image-storage.js'
import { MAX_NEW_VOTERS_PER_NETWORK, NEW_VOTER_LIMIT_MESSAGE, POLL_FULL_MESSAGE } from './limits.js'
import { NewVoterLimit } from './new-voter-limit.js'
import { publicPollReader } from './shared-poll-router.js'
import type { SharedPollStore } from './shared-poll-store.js'

const slug = '0b9c1f4e-6a55-4d0e-9f0b-2f4a7c1d8e90'

afterEach(() => { vi.restoreAllMocks() })

describe('NewVoterLimit', () => {
  it('counts new voters per key, gives a place back and forgets after a day', () => {
    const limit = new NewVoterLimit()
    const start = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(start)
    for (let index = 0; index < MAX_NEW_VOTERS_PER_NETWORK; index += 1) expect(limit.take('a')).toBe(true)
    expect(limit.take('a')).toBe(false)
    expect(limit.take('b')).toBe(true)
    limit.giveBack('a')
    expect(limit.take('a')).toBe(true)
    expect(limit.take('a')).toBe(false)
    clock.mockReturnValue(start + 25 * 3600000)
    expect(limit.take('a')).toBe(true)
  })
})

describe('public poll votes', () => {
  const vote = async (store: Partial<SharedPollStore>, times = 1, path = slug) => {
    const app = express()
    app.set('trust proxy', true)
    app.use(express.json())
    app.use('/polls', publicPollReader(store as SharedPollStore, {} as ImageStorage, false))
    const server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now')
    try {
      const responses: { status: number; message?: string }[] = []
      for (let index = 0; index < times; index += 1) {
        // Cách nhau một phút để không chạm giới hạn tốc độ của từng link.
        clock.mockReturnValue(now + index * 60_000)
        const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/polls/${path}/vote`, {
          method: 'POST',
          // Cùng dải /64 thì tính là một mạng.
          headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': `2001:db8:1:2::${(index + 1).toString(16)}` },
          body: JSON.stringify({ choice: 'A' }),
        })
        const body = await response.json() as { message?: string }
        responses.push({ status: response.status, ...(body?.message ? { message: body.message } : {}) })
      }
      return responses
    } finally {
      clock.mockRestore()
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  }

  it('stops new voters of one network after the limit but not someone who already voted', async () => {
    const store = { hasVoted: vi.fn(async () => false), vote: vi.fn(async () => true), get: vi.fn(async () => null) }
    const responses = await vote(store, MAX_NEW_VOTERS_PER_NETWORK + 1)
    expect(responses.slice(0, -1).every(response => response.status === 200)).toBe(true)
    expect(responses.at(-1)).toEqual({ status: 429, message: NEW_VOTER_LIMIT_MESSAGE })
    expect(store.vote).toHaveBeenCalledTimes(MAX_NEW_VOTERS_PER_NETWORK)
    const returning = { ...store, hasVoted: vi.fn(async () => true) }
    expect((await vote(returning, MAX_NEW_VOTERS_PER_NETWORK + 1)).at(-1)?.status).toBe(200)
  })

  it('tells a full poll from an ended one, and treats the link case-insensitively', async () => {
    const open = { expires: Date.now() + 1000, expired: false, choice: null, reaction: null, reactions: {}, totals: null }
    const refused = { hasVoted: vi.fn(async () => false), vote: vi.fn(async () => false) }
    expect(await vote({ ...refused, get: vi.fn(async () => open) }, 1, slug.toUpperCase())).toEqual([{ status: 409, message: POLL_FULL_MESSAGE }])
    expect(refused.vote).toHaveBeenCalledWith(slug, expect.any(String), 'A', '')
    expect((await vote({ ...refused, get: vi.fn(async () => null) }))[0]?.status).toBe(410)
  })
})
