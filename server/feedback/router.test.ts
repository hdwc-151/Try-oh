// @vitest-environment node
import express from 'express'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import { createFeedbackRouter } from './router.js'

const member: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'User', createdAt: new Date().toISOString(), role: 'user', status: 'active' }

describe('feedback routes', () => {
  let server: Server
  let baseUrl: string
  const send = vi.fn(async () => undefined)

  beforeEach(async () => {
    send.mockClear()
    const router = createFeedbackRouter({ send })
    const app = express()
    app.set('trust proxy', 1)
    app.use(express.json())
    app.use('/api/feedback', (request, _response, next) => { request.authUser = member; next() }, router)
    app.use('/api/support', router)
    server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  })
  afterEach(async () => { await new Promise(resolve => server.close(resolve)) })

  const post = (path: string, body: unknown, ip: string) => fetch(baseUrl + path, {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': ip }, body: JSON.stringify(body),
  })
  const letter = { category: 'question', message: 'Cho mình hỏi về gói Plus nhé.', contactEmail: 'guest@example.com' }

  it('caps guest mail for the whole system without blocking signed-in users', async () => {
    // Thư không hợp lệ không được tính vào trần chung.
    for (let index = 0; index < 5; index += 1) expect((await post('/support', { ...letter, contactEmail: '' }, `10.1.0.${index}`)).status).toBe(400)
    for (let index = 0; index < 100; index += 1) expect((await post('/support', letter, `10.0.0.${index}`)).status).toBeLessThan(300)
    const blocked = await post('/support', letter, '10.2.0.1')
    expect(blocked.status).toBe(429)
    expect(send).toHaveBeenCalledTimes(100)
    expect((await post('/feedback', letter, '10.2.0.1')).status).toBeLessThan(300)
  })

  it('counts one IPv6 /64 network as one sender', async () => {
    const statuses: number[] = []
    for (let index = 1; index <= 6; index += 1) statuses.push((await post('/support', letter, `2001:db8:1:2::${index}`)).status)
    expect(statuses.at(-1)).toBe(429)
    expect((await post('/support', letter, '2001:db8:1:3::1')).status).toBeLessThan(300)
  })
})
