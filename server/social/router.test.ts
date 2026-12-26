// @vitest-environment node
import express from 'express'
import sharp from 'sharp'
import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { StorageCleanup } from '../storage/storage-cleanup.js'
import { SOCIAL_WRITE_BURST } from './limits.js'
import { createSocialRouter, withoutKocSnapshot, type SocialRouterHooks } from './router.js'
import type { SocialService } from './social-service.js'
import type { SocialSnapshot } from './types.js'

const user: PublicUser = { id: 'koc-1', email: 'koc@example.com', displayName: 'KOC', createdAt: new Date().toISOString(), role: 'koc', status: 'active' }
const ownPost = { id: 'social-post', owner: { id: 'koc-1' }, imageUrls: ['/uploads/legacy.webp'] }

describe('social router /post-delete', () => {
  let server: Server | null = null
  afterEach(async () => { if (server) await new Promise<void>(resolve => server!.close(() => resolve())); server = null })

  const start = async (hooks?: SocialRouterHooks) => {
    const snapshot = { posts: [], creatorFeed: [ownPost], marker: 'snapshot' }
    const store = {
      snapshot: vi.fn(async () => snapshot),
      act: vi.fn(async () => ({ ...snapshot, marker: 'acted' })),
      ownedImageUrls: vi.fn(async (userId: string, _kind: string, id: string) => (userId === ownPost.owner.id && id === ownPost.id ? ownPost.imageUrls : [])),
    }
    const cleanup = { enqueue: vi.fn(async () => undefined) }
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api/social', createSocialRouter(store as unknown as SocialService, {} as ImageStorage, cleanup as unknown as StorageCleanup, hooks))
    server = app.listen(0)
    await new Promise<void>(resolve => server!.once('listening', () => resolve()))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/social/post-delete`
    const remove = async (id: unknown) => {
      const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
      return { status: response.status, body: await response.json() as { marker: string } }
    }
    return { store, cleanup, remove }
  }

  it('lets the KOC module delete its own posts and returns a fresh snapshot', async () => {
    const deleteKocPost = vi.fn(async (_userId: string, postId: string) => postId === 'koc-post')
    const { store, cleanup, remove } = await start({ deleteKocPost })
    expect(await remove('koc-post')).toEqual({ status: 200, body: expect.objectContaining({ marker: 'snapshot' }) })
    expect(deleteKocPost).toHaveBeenCalledWith('koc-1', 'koc-post')
    expect(store.act).not.toHaveBeenCalled()
    expect(cleanup.enqueue).not.toHaveBeenCalled()

    // Bài mạng xã hội thường (bài KOC cũ): router xoá như trước.
    expect(await remove('social-post')).toEqual({ status: 200, body: expect.objectContaining({ marker: 'acted' }) })
    expect(store.act).toHaveBeenCalledWith('koc-1', 'post-delete', { id: 'social-post' })
    expect(cleanup.enqueue).toHaveBeenCalledWith(['legacy.webp'], 'post_deleted')
  })

  it('keeps the old behaviour without hooks or without a string id', async () => {
    const deleteKocPost = vi.fn(async () => true)
    const { store, remove } = await start({ deleteKocPost })
    await remove(42)
    expect(deleteKocPost).not.toHaveBeenCalled()
    expect(store.act).toHaveBeenCalledTimes(1)

    await new Promise<void>(resolve => server!.close(() => resolve())); server = null
    const plain = await start()
    expect((await plain.remove('social-post')).body.marker).toBe('acted')
  })
})

describe('withoutKocSnapshot (luồng KOC tắt)', () => {
  const koc = { id: 'koc-1', username: 'koc', name: 'KOC', avatar: '', creator: true, koc: true }
  const admin = { id: 'admin-1', username: 'admin', name: 'Admin', avatar: '', creator: true }
  const friend = { id: 'friend-1', username: 'ban', name: 'Bạn', avatar: '' }
  const post = (id: string, owner: typeof friend) => ({ id, owner, caption: '', imageUrls: [], visibility: 'public' as const, groupIds: [], createdAt: 1, creator: Boolean(owner.creator) })
  const outfit = { id: 'o1', frontImageUrl: '/a.webp', backImageUrl: null, official: false, inspiration: { postId: 'koc-post', koc: { id: 'koc-1', name: 'KOC', username: 'koc' } } }
  const snapshot = {
    posts: [post('p1', friend), post('p2', koc)],
    creatorFeed: [post('c1', admin), post('c2', koc)],
    creators: [{ person: koc, following: true }, { person: admin, following: false }],
    following: [koc],
    followingIds: ['koc-1'],
    notifications: [
      { id: 'n1', kind: 'request', text: '', targetId: '', read: false, createdAt: 1 },
      { id: 'n2', kind: 'koc-post-approved', text: '', targetId: '', read: false, createdAt: 1 },
    ],
    polls: [{ id: 'poll', outfits: [outfit] }],
  } as unknown as SocialSnapshot

  it('bỏ bài, hồ sơ, theo dõi, thông báo duyệt và nguồn cảm hứng của KOC', () => {
    const result = withoutKocSnapshot(snapshot)
    expect(result.posts.map(item => item.id)).toEqual(['p1'])
    expect(result.creatorFeed.map(item => item.id)).toEqual(['c1'])
    expect(result.creators.map(item => item.person.id)).toEqual(['admin-1'])
    expect(result.following).toEqual([])
    expect(result.followingIds).toEqual([])
    expect(result.notifications.map(item => item.id)).toEqual(['n1'])
    expect(result.polls[0]!.outfits[0]).not.toHaveProperty('inspiration')
  })

  it('router ẩn bài KOC khi kocEnabled = false', async () => {
    const store = { snapshot: vi.fn(async () => snapshot) }
    const app = express()
    app.use((request, _response, next) => { request.authUser = user; next() })
    app.use('/api/social', createSocialRouter(store as unknown as SocialService, {} as ImageStorage, undefined, { kocEnabled: false }))
    const server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    try {
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/social`)
      const body = await response.json() as SocialSnapshot
      expect(body.posts.map(item => item.id)).toEqual(['p1'])
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})

describe('social router /publish (KOC)', () => {
  const start = async (role: PublicUser['role']) => {
    const store = { snapshot: vi.fn(async () => ({ posts: [] })), act: vi.fn(async () => ({ posts: [] })) }
    const images = { save: vi.fn(async () => 'saved.webp'), publicUrl: vi.fn((key: string) => `/uploads/${key}`) }
    const app = express()
    app.use((request, _response, next) => { request.authUser = { ...user, role }; next() })
    app.use('/api/social', createSocialRouter(store as unknown as SocialService, images as unknown as ImageStorage))
    const server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/social/publish`
    return { store, images, server, url }
  }

  it('từ chối tài khoản KOC trước khi nhận, nén hay lưu ảnh', async () => {
    const { store, images, server, url } = await start('koc')
    try {
      const form = new FormData()
      form.append('images', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }), 'outfit.jpg')
      form.append('kind', 'post')
      const response = await fetch(url, { method: 'POST', body: form })
      expect(response.status).toBe(403)
      expect(await response.json()).toEqual({ message: 'Tài khoản KOL/KOC không dùng được tính năng này.' })
      expect(images.save).not.toHaveBeenCalled()
      expect(store.act).not.toHaveBeenCalled()
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })

  it('người dùng thường vẫn vào luồng đăng (thiếu ảnh thì báo 400)', async () => {
    const { store, server, url } = await start('user')
    try {
      const form = new FormData()
      form.append('kind', 'post')
      const response = await fetch(url, { method: 'POST', body: form })
      expect(response.status).toBe(400)
      expect(store.act).not.toHaveBeenCalled()
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  })
})

describe('social router /publish (gửi lại cùng mã)', () => {
  const clientId = '0b9c1f4e-6a55-4d0e-9f0b-2f4a7c1d8e90'
  const publish = async (owned: () => string[]) => {
    const store = { snapshot: vi.fn(async () => ({ posts: [] })), act: vi.fn(async () => ({ posts: [] })), ownedImageUrls: vi.fn(async () => owned()) }
    let saved = 0
    const images = { save: vi.fn(async () => `new-${++saved}.webp`), publicUrl: (key: string) => `/uploads/${key}` }
    const cleanup = { enqueue: vi.fn(async () => undefined) }
    const app = express()
    app.use((request, _response, next) => { request.authUser = { ...user, role: 'user' }; next() })
    app.use('/api/social', createSocialRouter(store as unknown as SocialService, images as unknown as ImageStorage, cleanup as unknown as StorageCleanup))
    const server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    try {
      const photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer()
      const form = new FormData()
      form.append('images', new Blob([new Uint8Array(photo)], { type: 'image/png' }), 'outfit.png')
      form.append('kind', 'post')
      form.append('clientId', clientId)
      const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/social/publish`, { method: 'POST', body: form })
      return { status: response.status, store, images, cleanup }
    } finally {
      await new Promise<void>(resolve => server.close(() => resolve()))
    }
  }

  it('dùng mã của app làm id bài', async () => {
    const { status, store, cleanup } = await publish(() => [])
    expect(status).toBe(200)
    expect(store.act).toHaveBeenCalledWith('koc-1', 'post-create', expect.objectContaining({ clientId, imageUrls: ['/uploads/new-1.webp'] }))
    expect(cleanup.enqueue).not.toHaveBeenCalled()
  })

  it('bài đã đăng rồi thì không xử lý ảnh hay tạo bài lần nữa', async () => {
    const { status, store, images } = await publish(() => ['/uploads/old.webp'])
    expect(status).toBe(200)
    expect(images.save).not.toHaveBeenCalled()
    expect(store.act).not.toHaveBeenCalled()
  })

  it('hai lượt chạy cùng lúc: dọn ảnh thừa của lượt sau', async () => {
    let checks = 0
    const { status, cleanup } = await publish(() => (++checks === 1 ? [] : ['/uploads/old.webp']))
    expect(status).toBe(200)
    expect(cleanup.enqueue).toHaveBeenCalledWith(['new-1.webp'], 'post_upload_duplicate')
  })
})

describe('social router: tài khoản đã đổi, giới hạn thao tác và số giờ', () => {
  const start = async () => {
    const store = { snapshot: vi.fn(async () => ({ posts: [] })), act: vi.fn(async (_user: string, _action: string, _body: Record<string, unknown>) => ({ posts: [] })) }
    let saved = 0
    const images = { save: vi.fn(async () => `new-${++saved}.webp`), publicUrl: (key: string) => `/uploads/${key}` }
    const app = express()
    app.use(express.json())
    app.use((request, _response, next) => { request.authUser = { ...user, id: 'user-1', role: 'user' }; next() })
    app.use('/api/social', createSocialRouter(store as unknown as SocialService, images as unknown as ImageStorage))
    const errors: express.ErrorRequestHandler = (error, _request, response, _next) => { response.status((error as { statusCode?: number }).statusCode ?? 500).end() }
    app.use(errors)
    const server = app.listen(0)
    await new Promise<void>(resolve => server.once('listening', () => resolve()))
    return { store, images, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/social`, close: () => new Promise<void>(resolve => server.close(() => resolve())) }
  }
  const post = (url: string, headers: Record<string, string> = {}) => fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}' })

  it('từ chối khi header báo tài khoản khác, cho qua khi khớp hoặc không gửi', async () => {
    const { store, images, url, close } = await start()
    try {
      const form = new FormData()
      form.append('images', new Blob([new Uint8Array([1])], { type: 'image/png' }), 'a.png')
      expect((await fetch(`${url}/publish`, { method: 'POST', headers: { 'X-Fitsy-Account': 'other' }, body: form })).status).toBe(409)
      expect((await post(`${url}/poll-create`, { 'X-Fitsy-Account': 'other' })).status).toBe(409)
      const avatar = new FormData()
      avatar.append('avatar', new Blob([new Uint8Array([1])], { type: 'image/png' }), 'a.png')
      expect((await fetch(`${url}/avatar`, { method: 'POST', headers: { 'X-Fitsy-Account': 'other' }, body: avatar })).status).toBe(409)
      expect(images.save).not.toHaveBeenCalled()
      expect(store.act).not.toHaveBeenCalled()
      expect((await post(`${url}/poll-create`, { 'X-Fitsy-Account': 'user-1' })).status).toBe(200)
      expect((await post(`${url}/poll-create`)).status).toBe(200)
      expect(store.act).toHaveBeenCalledTimes(2)
    } finally { await close() }
  })

  it('giới hạn số thao tác ghi của một người nhưng vẫn cho đọc', async () => {
    const { url, close } = await start()
    try {
      const statuses: number[] = []
      for (let index = 0; index < SOCIAL_WRITE_BURST * 2; index += 1) statuses.push((await post(`${url}/vote`)).status)
      expect(statuses.slice(0, SOCIAL_WRITE_BURST).every(status => status === 200)).toBe(true)
      expect(statuses).toContain(429)
      expect((await fetch(url)).status).toBe(200)
    } finally { await close() }
  })

  it('chỉ đọc số giờ từ một trường dạng chuỗi', async () => {
    const { store, url, close } = await start()
    try {
      const photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).png().toBuffer()
      const hours = async (...values: string[]) => {
        const form = new FormData()
        for (let index = 0; index < 2; index += 1) form.append('images', new Blob([new Uint8Array(photo)], { type: 'image/png' }), 'a.png')
        form.append('kind', 'poll')
        for (const value of values) form.append('hours', value)
        await fetch(`${url}/publish`, { method: 'POST', body: form })
        return store.act.mock.lastCall?.[2].hours
      }
      expect(await hours()).toBe(24)
      expect(await hours('6')).toBe(6)
      expect(await hours('6', '6')).toBeNaN()
    } finally { await close() }
  })
})
