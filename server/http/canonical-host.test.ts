// @vitest-environment node
import { request as httpRequest, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterEach, describe, expect, it } from 'vitest'
import { redirectToAppDomain } from './canonical-host.js'

const APP = 'https://fitsy.example'
const OLD = 'https://fitsy-old.onrender.com'
const HTML = 'text/html,application/xhtml+xml,*/*;q=0.8'

describe('redirectToAppDomain', () => {
  let server: Server | undefined
  afterEach(() => { server?.close() })

  /** Dùng node:http vì fetch không cho tự đặt header Host. */
  const call = async (path: string, { host = 'fitsy-old.onrender.com', accept = HTML, method = 'GET', app = APP, old = OLD } = {}) => {
    const web = express()
    web.use(redirectToAppDomain(app, old))
    web.use((_request, response) => { response.send('ok') })
    server = web.listen(0, '127.0.0.1')
    await new Promise((resolve) => server!.once('listening', resolve))
    const { port } = server.address() as AddressInfo
    return new Promise<{ status?: number; location?: string }>((resolve, reject) => {
      httpRequest({ port, path, method, host: '127.0.0.1', headers: { host, accept } }, (response) => {
        response.resume()
        resolve({ status: response.statusCode, location: response.headers.location })
      }).on('error', reject).end()
    })
  }

  it('mở trang bằng địa chỉ cũ thì sang tên miền mới, giữ đường dẫn và tham số', async () => {
    expect(await call('/ban-be?invite=abc%20d')).toEqual({ status: 302, location: `${APP}/ban-be?invite=abc%20d` })
  })

  it.each([
    ['API của app', '/api/health', {}],
    ['ảnh người dùng', '/uploads/a.webp', {}],
    ['ảnh tĩnh app tải', '/sample-closet/a.webp', { accept: 'image/*' }],
    ['lệnh kiểm tra server', '/', { accept: '*/*' }],
    ['đã ở tên miền mới', '/phong-thu', { host: 'fitsy.example' }],
    ['không phải mở trang', '/phong-thu', { method: 'POST' }],
    ['chưa có tên miền riêng', '/phong-thu', { app: OLD }],
    ['không chạy trên Render', '/phong-thu', { old: '' }],
  ])('không chuyển: %s', async (_name, path, options) => {
    expect((await call(path, options)).status).toBe(200)
  })

  it('đường dẫn bắt đầu bằng // không đưa sang trang lạ', async () => {
    const { location } = await call('//evil.example/login')
    expect(new URL(location!).host).toBe('fitsy.example')
  })
})
