import express from 'express'
import type { AddressInfo } from 'node:net'
import { expect, it } from 'vitest'
import { claimGeneration, generationIdempotency } from './generation-idempotency.js'
import { MemoryGenerationRequestStore } from '../services/generation-requests.js'

it('accepts existing Fitsy clients and replays a returned key without running the provider twice', async () => {
  const app = express()
  app.use((req, _res, next) => { req.authUser = { id: 'existing-account' } as Express.Request['authUser']; next() })
  let calls = 0
  app.post('/', generationIdempotency(new MemoryGenerationRequestStore(), true), async (_req, res) => {
    if (await claimGeneration(res)) res.json({ calls: ++calls })
  })
  const server = app.listen(0)
  const url = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  try {
    const first = await fetch(url, { method: 'POST' })
    expect(first.status).toBe(200)
    const key = first.headers.get('Idempotency-Key')
    expect(key).toBeTruthy()
    const repeat = await fetch(url, { method: 'POST', headers: { 'Idempotency-Key': key! } })
    expect(await repeat.json()).toEqual({ calls: 1 })
    expect(repeat.headers.get('Idempotency-Replayed')).toBe('true')
    const invalid = await fetch(url, { method: 'POST', headers: { 'Idempotency-Key': 'bad' } })
    expect(invalid.status).toBe(400)
    expect(calls).toBe(1)
  } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())) }
})
