// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import { claimGeneration, generationIdempotency, generationReceipt } from './generation-idempotency.js'
import { createFixedWindowRateLimit } from './rate-limit.js'
import { MemoryGenerationRequestStore } from '../services/generation-requests.js'

describe('AI HTTP idempotency', () => {
  it('handles simultaneous requests, replay, conflicts and user isolation', async () => {
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => {
      request.authUser = { id: request.get('X-Test-User') ?? 'user-a' } as Express.Request['authUser']
      next()
    })
    let resolve!: () => void
    const gate = new Promise<void>(done => { resolve = done })
    let started!: () => void
    const ready = new Promise<void>(done => { started = done })
    let calls = 0
    const store = new MemoryGenerationRequestStore()
    app.get('/generate', generationReceipt(store))
    app.post('/generate', generationIdempotency(store), async (_request, response) => {
      if (!(await claimGeneration(response))) return
      calls += 1
      started()
      await gate
      response.json({ imageUrl: '/uploads/test.webp', calls })
    })
    const server = app.listen(0)
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/generate'
    const send = (body: unknown = { garmentIds: ['a'] }, user = 'user-a', key = 'request-0001') => fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key, 'X-Test-User': user },
      body: JSON.stringify(body),
    })
    const readReceipt = (user = 'user-a') => fetch(url, {
      headers: { 'Idempotency-Key': 'request-0001', 'X-Test-User': user },
    })
    try {
      const pending = send()
      await ready
      const duplicate = await send()
      expect(duplicate.status).toBe(409)
      expect(await duplicate.json()).toMatchObject({ code: 'generation_in_progress' })
      expect(calls).toBe(1)
      expect((await readReceipt()).status).toBe(202)
      expect((await readReceipt('user-b')).status).toBe(404)
      resolve()
      const original = await pending
      const originalBody = await original.json()
      const receipt = await readReceipt()
      expect(receipt.headers.get('Cache-Control')).toBe('no-store')
      expect(await receipt.json()).toEqual({ status: 200, body: originalBody })
      const replay = await send()
      expect(replay.headers.get('Idempotency-Replayed')).toBe('true')
      expect(await replay.json()).toEqual(originalBody)
      expect(calls).toBe(1)
      expect((await send({ garmentIds: ['b'] })).status).toBe(409)
      expect((await send(undefined, 'user-b')).status).toBe(200)
      expect(calls).toBe(2)
      expect((await send(undefined, 'user-a', 'bad')).status).toBe(400)
    } finally {
      resolve()
      await new Promise<void>(done => server.close(() => done()))
    }
  })

  it('answers a known key without the limiter and records nothing for requests that were never claimed', async () => {
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = { id: 'user-a' } as Express.Request['authUser']; next() })
    const store = new MemoryGenerationRequestStore()
    const limiter = createFixedWindowRateLimit({ max: 2, windowMs: 60_000, key: request => request.authUser.id })
    app.post('/generate', generationIdempotency(store, true, limiter), async (request, response) => {
      if ((request.body as { valid?: boolean }).valid !== true) { response.status(400).json({ message: 'invalid' }); return }
      if (!(await claimGeneration(response))) return
      response.json({ ok: true })
    })
    const server = app.listen(0)
    const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port + '/generate'
    const send = (key: string, valid = true) => fetch(url, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key }, body: JSON.stringify({ valid }),
    })
    try {
      expect((await send('request-0001')).status).toBe(200)
      expect((await send('request-0002', false)).status).toBe(400)
      expect((await send('request-0003')).status).toBe(429)
      expect(await store.find('user-a', 'request-0002')).toBeNull()
      expect(await store.find('user-a', 'request-0003')).toBeNull()
      const replay = await send('request-0001')
      expect(replay.status).toBe(200)
      expect(replay.headers.get('Idempotency-Replayed')).toBe('true')
    } finally {
      await new Promise<void>(done => server.close(() => done()))
    }
  })
})
