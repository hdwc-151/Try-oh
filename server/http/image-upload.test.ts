// @vitest-environment node
import express, { type ErrorRequestHandler } from 'express'
import { request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import multer from 'multer'
import sharp from 'sharp'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import { createImageUpload, validateImageContent } from './image-upload.js'
import { requireUploadAccount } from './upload-account.js'

const imageFile = (buffer: Buffer, mimetype: string) =>
  ({ fieldname: 'photo', originalname: 'photo', encoding: '7bit', mimetype, size: buffer.length, buffer }) as Express.Multer.File

const blank = (width: number, height: number, channels: 3 | 4 = 3) =>
  sharp({ create: { width, height, channels, background: '#557799' } })

describe('validateImageContent', () => {
  it('giữ nguyên ảnh cỡ thường', async () => {
    const buffer = await blank(600, 900).jpeg().toBuffer()
    const file = imageFile(buffer, 'image/jpeg')
    expect(await validateImageContent(file)).toEqual({ width: 600, height: 900, mimeType: 'image/jpeg' })
    expect(file.buffer).toBe(buffer)
  })

  it('nhận ảnh điện thoại 24 MP và thay bằng bản thu nhỏ', async () => {
    const file = imageFile(await blank(5_712, 4_284).jpeg().toBuffer(), 'image/jpeg')
    await validateImageContent(file)
    const light = await sharp(file.buffer).metadata()
    expect(file).toMatchObject({ mimetype: 'image/webp', size: file.buffer.length })
    expect(Math.max(light.width, light.height)).toBe(2_048)
  })

  it('từ chối PNG 16 bit interlaced: tệp nhỏ nhưng giải mã ra rất nặng', async () => {
    const png = await blank(2_600, 2_600, 4).toColourspace('rgb16').png({ progressive: true }).toBuffer()
    expect(await sharp(png).metadata()).toMatchObject({ depth: 'ushort', isProgressive: true })
    await expect(validateImageContent(imageFile(png, 'image/png'))).rejects.toMatchObject({ code: 'LIMIT_FILE_SIZE' })
  })

  it('từ chối SVG và tệp hỏng dù khai là PNG', async () => {
    for (const content of ['<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>', 'không phải ảnh']) {
      await expect(validateImageContent(imageFile(Buffer.from(content), 'image/png'))).rejects.toBeInstanceOf(multer.MulterError)
    }
  })
})

describe('createImageUpload', () => {
  let server: Server
  let base: string
  let held: Array<() => void>

  beforeEach(() => {
    held = []
    const upload = createImageUpload(1)
    const app = express()
    app.use((request, _response, next) => {
      request.authUser = { id: request.get('X-Test-User') ?? 'user' } as Express.Request['authUser']
      next()
    })
    app.post('/upload', requireUploadAccount, upload.single('photo'), (request, response) => {
      response.json({ size: request.file?.size ?? 0, name: request.body.name })
    })
    app.post('/hold', upload.single('photo'), (_request, response) => { held.push(() => { response.json({ ok: true }) }) })
    const onError: ErrorRequestHandler = (error, _request, response, _next) => {
      response.status(error instanceof AuthError ? error.statusCode : 400).json({ code: (error as { code?: string }).code })
    }
    app.use(onError)
    server = app.listen(0)
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterEach(() => { server.closeAllConnections(); server.close() })

  const form = (bytes: number, fields: Record<string, string> = {}) => {
    const body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.set(name, value)
    if (bytes) body.set('photo', new File([new Uint8Array(bytes)], 'a.jpg', { type: 'image/jpeg' }))
    return body
  }
  const post = (path: string, body: FormData, headers: Record<string, string> = {}, signal?: AbortSignal) =>
    fetch(base + path, { method: 'POST', body, headers, signal })

  it('nhận ảnh kèm trường chữ', async () => {
    const response = await post('/upload', form(2_000, { name: 'Áo' }))
    expect(await response.json()).toEqual({ size: 2_000, name: 'Áo' })
  })

  it('giới hạn số trường, độ dài và tên trường chữ', async () => {
    const many = Object.fromEntries(Array.from({ length: 21 }, (_, index) => [`f${index}`, 'x']))
    expect(await (await post('/upload', form(10, many))).json()).toEqual({ code: 'LIMIT_FIELD_COUNT' })
    expect(await (await post('/upload', form(10, { name: 'x'.repeat(70_000) }))).json()).toEqual({ code: 'LIMIT_FIELD_VALUE' })
    expect(await (await post('/upload', form(10, { 'name[a]': 'x' }))).json()).toEqual({ code: 'LIMIT_FIELD_NESTING' })
  })

  it('từ chối ngay khi Content-Length vượt mức của đường dẫn', async () => {
    const status = await new Promise<number | undefined>((resolve, reject) => {
      const request = httpRequest(`${base}/upload`, {
        method: 'POST',
        headers: { 'Content-Type': 'multipart/form-data; boundary=x', 'Content-Length': 50 * 1024 * 1024 },
      }, (response) => { resolve(response.statusCode); request.destroy() })
      request.on('error', reject)
      request.flushHeaders()
    })
    expect(status).toBe(400)
  })

  it('giới hạn số lần tải lên theo từng người', async () => {
    const headers = { 'X-Test-User': 'busy' }
    let accepted = 0
    let last = await post('/upload', form(1), headers)
    while (last.status === 200 && accepted < 200) {
      accepted += 1
      await last.arrayBuffer()
      last = await post('/upload', form(1), headers)
    }
    expect(accepted).toBeGreaterThanOrEqual(120)
    expect(last.status).toBe(429)
    expect((await post('/upload', form(1), { 'X-Test-User': 'other' })).status).toBe(200)
  })

  it('client ngắt sau khi gửi xong thì chỗ vẫn bị giữ tới khi xử lý xong', async () => {
    const headers = { 'X-Test-User': 'aborter' }
    const nineMb = 9 * 1024 * 1024
    const client = new AbortController()
    const abandoned = Array.from({ length: 4 }, () => post('/hold', form(nineMb), headers, client.signal).catch(() => null))
    await vi.waitFor(() => expect(held).toHaveLength(4), { timeout: 5_000 })
    client.abort()
    await Promise.all(abandoned)

    const next = post('/hold', form(nineMb), headers)
    await new Promise((resolve) => setTimeout(resolve, 200))
    expect(held).toHaveLength(4)
    for (const finish of held.slice()) finish()
    await vi.waitFor(() => expect(held).toHaveLength(5), { timeout: 5_000 })
    held[4]!()
    expect((await next).status).toBe(200)
  })

  it('từ chối ảnh gửi từ tab của tài khoản khác, client cũ không gửi header vẫn được', async () => {
    expect((await post('/upload', form(10), { 'X-Fitsy-Account': 'someone-else' })).status).toBe(409)
    expect((await post('/upload', form(10), { 'X-Fitsy-Account': 'user' })).status).toBe(200)
    expect((await post('/upload', form(10))).status).toBe(200)
  })
})
