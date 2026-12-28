// Exercises a built server using isolated SQLite, fake images and the mock AI.
// It never calls an external AI provider or touches a configured production DB.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createServer } from 'node:net'
import { setTimeout as delay } from 'node:timers/promises'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import Database from 'better-sqlite3'

const socket = createServer()
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
const port = socket.address().port
await new Promise(resolve => socket.close(resolve))
const directory = await mkdtemp(path.join(tmpdir(), 'tryoh-smoke-'))
const base = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, ['dist-server/index.js'], {
  env: { ...process.env, NODE_ENV: 'production', ALLOW_LOCAL_BACKENDS: 'true', HOST: '127.0.0.1', PORT: String(port), APP_BASE_URL: base, DATA_DIR: directory, PERSISTENCE_BACKEND: 'sqlite', AUTH_BACKEND: 'local', IMAGE_STORAGE: 'local', IMAGE_PROVIDER: 'mock', MOCK_DELAY_MS: '0', COOKIE_SECURE: 'false', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', PAYOS_API_KEY: '', MOMO_SECRET_KEY: '', AI_DAILY_REQUEST_LIMIT: '', FEATURE_KOC: 'true' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
child.stdout.on('data', chunk => { output += chunk })
child.stderr.on('data', chunk => { output += chunk })
let cookie = ''
const json = (method, body, headers = {}) => ({
  method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
})
const request = (url, init = {}) => fetch(base + url, {
  ...init,
  headers: { Cookie: cookie, 'X-Fitting-Room-Request': '1', ...init.headers },
  signal: AbortSignal.timeout(20_000),
})
try {
  let healthy = false
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (child.exitCode !== null) throw new Error('Server exited: ' + output)
    try { healthy = (await request('/api/health')).ok } catch {}
    if (healthy) break
    await delay(100)
  }
  assert(healthy, 'Built server must become healthy: ' + output)
  const html = await request('/')
  assert.equal(html.status, 200)
  assert.match(await html.text(), /<div id="root"><\/div>/)
  const register = await request('/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'smoke@example.com', displayName: 'Smoke test', password: 'smoke-password-123' }),
  })
  const registered = await register.json()
  assert.equal(register.status, 201, JSON.stringify(registered))
  cookie = register.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const png = await sharp({ create: { width: 64, height: 96, channels: 3, background: '#336699' } }).png().toBuffer()
  const photo = () => new Blob([png], { type: 'image/png' })
  const person = new FormData()
  person.set('personImage', photo(), 'person.png')
  const uploadedPerson = await request('/api/person-image', { method: 'POST', body: person })
  assert.equal(uploadedPerson.status, 201, await uploadedPerson.text())
  const garment = new FormData()
  garment.set('name', 'Áo sơ mi')
  garment.set('category', 'tops')
  const shirt = new Blob([await sharp('public/showcase/runway/items/03-shirt.webp').png().toBuffer()], { type: 'image/png' })
  garment.set('frontOriginal', shirt, 'shirt.png')
  garment.set('frontProcessed', shirt, 'shirt-processed.png')
  const uploadedGarment = await request('/api/garments', { method: 'POST', body: garment })
  assert.equal(uploadedGarment.status, 201)
  const garmentData = await uploadedGarment.json()
  const bag = new Blob([await sharp('public/showcase/runway/items/05-bag.webp').png().toBuffer()], { type: 'image/png' })
  garment.set('name', 'Túi đeo vai')
  garment.set('category', 'accessories')
  garment.set('frontOriginal', bag, 'bag.png')
  garment.set('frontProcessed', bag, 'bag-processed.png')
  const uploadedAccessory = await request('/api/garments', { method: 'POST', body: garment })
  assert.equal(uploadedAccessory.status, 201)
  const accessory = await uploadedAccessory.json()
  const key = randomUUID()
  const generate = () => request('/api/generations/angles/front', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ garmentIds: [garmentData.id], privacyConfirmed: true }),
  })
  const creditsBefore = await (await request('/api/generations/credits')).json()
  const first = await generate()
  assert.equal(first.status, 200)
  const firstBody = await first.json()
  const receipt = await request('/api/generations/receipt', { headers: { 'Idempotency-Key': key } })
  assert.equal(receipt.status, 200)
  assert.deepEqual(await receipt.json(), { status: 200, body: firstBody })
  const replay = await generate()
  assert.equal(replay.headers.get('Idempotency-Replayed'), 'true')
  assert.deepEqual(await replay.json(), firstBody)
  const creditsAfter = await (await request('/api/generations/credits')).json()
  assert.equal(creditsAfter.remaining, creditsBefore.remaining - 1)
  const outfits = await (await request('/api/generations/outfits')).json()
  assert.equal(outfits.items.length, 1)
  assert.equal((await request(firstBody.imageUrl)).status, 200)
  const appLogin = await request('/api/auth/login', json('POST', {
    email: 'smoke@example.com', password: 'smoke-password-123',
  }, { Cookie: '' }))
  assert.equal(appLogin.status, 200)
  assert.equal((await appLogin.json()).user.id, registered.user.id)
  const tokenCookie = appLogin.headers.getSetCookie()[0].split(';')[0]
  const appHeaders = { Cookie: '', Authorization: 'Bearer ' + decodeURIComponent(tokenCookie.slice(tokenCookie.indexOf('=') + 1)) }
  const titlePath = '/api/generations/outfits/' + outfits.items[0].id + '/title'
  assert.deepEqual(await (await request(titlePath, json('PUT', { title: 'Bộ đi làm' }, appHeaders))).json(), { updated: true })
  assert.equal((await (await request('/api/generations/outfits')).json()).items[0].title, 'Bộ đi làm')
  const searchClothes = '/api/garments?q=ao+so+mi&limit=1'
  const clothes = await request(searchClothes, { headers: appHeaders })
  assert.equal(clothes.status, 200)
  assert.equal(clothes.headers.get('Cache-Control'), 'private, no-store')
  const foundClothes = await clothes.json()
  assert.deepEqual(foundClothes.items.map(item => item.id), [garmentData.id])
  assert.equal(foundClothes.total, 1)
  assert.equal(foundClothes.nextOffset, null)
  const foundAccessory = await (await request('/api/garments?q=phu+kien&category=accessories')).json()
  assert.deepEqual(foundAccessory.items.map(item => item.id), [accessory.id])
  assert.equal((await (await request('/api/garments?q=tui&category=tops')).json()).total, 0)
  const outfitSearch = '/api/generations/outfits?q=ao+so+mi&limit=1'
  assert.equal((await (await request(outfitSearch, { headers: appHeaders })).json()).items[0].id, outfits.items[0].id)
  assert.equal((await (await request('/api/generations/outfits?q=di+lam')).json()).total, 1)
  assert.equal((await (await request(outfitSearch + '&angle=complete')).json()).total, 0)
  assert.equal((await request('/api/garments?q=' + 'x'.repeat(97))).status, 400)
  assert.deepEqual(await (await request(titlePath, json('PUT', { title: '' }))).json(), { updated: true })
  assert.deepEqual(await (await request(titlePath, json('PUT', { title: 'Tên cũ', onlyIfUnset: true }, appHeaders))).json(), { updated: false })
  assert.equal((await (await request('/api/generations/outfits', { headers: appHeaders })).json()).items[0].title, '')

  const other = await request('/api/auth/register', json('POST', {
    email: 'other-smoke@example.com', displayName: 'Second account', password: 'other-smoke-password-123',
  }, { Cookie: '' }))
  assert.equal(other.status, 201)
  const otherHeaders = { Cookie: other.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') }
  const otherUserId = (await other.json()).user.id
  assert.deepEqual((await (await request('/api/generations/outfits', { headers: otherHeaders })).json()).items, [])
  assert.equal((await request(titlePath, json('PUT', { title: 'Tên của người khác' }, otherHeaders))).status, 404)
  assert.deepEqual((await (await request(searchClothes, { headers: otherHeaders })).json()).items, [])
  assert.deepEqual((await (await request(outfitSearch, { headers: otherHeaders })).json()).items, [])
  assert.equal((await request(searchClothes, { headers: { Cookie: '' } })).status, 401)
  for (const path of ['/api/garments', '/api/garments/ai-extract']) {
    assert.equal((await request(path, {
      method: 'POST', headers: { ...otherHeaders, 'X-Fitsy-Account': registered.user.id }, body: new FormData(),
    })).status, 409)
  }

  if (process.argv.includes('--browser')) {
    const roles = []
    const fixtures = new Database(path.join(directory, 'fitting-room.sqlite'), { fileMustExist: true })
    try {
      for (const role of ['koc', 'moderator', 'admin']) {
        const account = await request('/api/auth/register', json('POST', {
          email: `${role}@smoke.invalid`, displayName: `Smoke ${role}`, password: 'smoke-password-123',
        }, { Cookie: '' }))
        const data = await account.json()
        assert.equal(account.status, 201, JSON.stringify(data))
        assert.equal(fixtures.prepare('UPDATE users SET role=? WHERE id=?').run(role, data.user.id).changes, 1)
        const cookies = account.headers.getSetCookie().map(value => value.split(';')[0])
        const token = cookies.find(value => value.startsWith('fitting_room_session='))?.slice('fitting_room_session='.length)
        assert(token, 'Role fixtures need a local auth session.')
        roles.push({ role, id: data.user.id, cookie: cookies.join('; '), token: decodeURIComponent(token) })
      }
    } finally { fixtures.close() }

    const creator = roles.find(account => account.role === 'koc')
    const moderator = roles.find(account => account.role === 'moderator')
    const admin = roles.find(account => account.role === 'admin')
    const fromApp = account => ({ Cookie: '', Authorization: `Bearer ${account.token}` })
    const kocStats = await request('/api/koc/stats', { headers: fromApp(creator) })
    assert.equal(kocStats.status, 200)
    const kocDraft = new FormData()
    kocDraft.set('images', photo(), 'koc-draft.png')
    kocDraft.set('data', JSON.stringify({ title: 'Bài thử KOC' }))
    const createdDraft = await request('/api/koc/posts', { method: 'POST', headers: fromApp(creator), body: kocDraft })
    assert.equal(createdDraft.status, 201)
    const draft = await createdDraft.json()
    assert.equal(draft.status, 'draft')
    const ownDrafts = await request('/api/koc/posts', { headers: fromApp(creator) })
    assert.equal((await ownDrafts.json()).items[0].id, draft.id)
    assert.equal((await request('/api/admin/summary', { headers: fromApp(creator) })).status, 403)
    assert.equal((await request('/api/admin/summary', { headers: fromApp(moderator) })).status, 200)
    assert.equal((await request('/api/admin/summary', { headers: fromApp(admin) })).status, 200)

    const reason = 'Báo cáo kiểm thử từ web'
    const reported = await request('/api/social/report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId: creator.id, reason }),
    })
    assert.equal(reported.status, 200, await reported.text())
    const reports = '/api/admin/moderation/reports'
    const queue = await request(reports, { headers: fromApp(moderator) })
    assert.equal(queue.status, 200)
    const report = (await queue.json()).items.find(item => item.reason === reason)
    assert(report, 'The web report must appear in the moderator queue.')
    const resolve = account => request(`${reports}/${report.id}`, {
      method: 'POST', headers: { ...fromApp(account), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'dismissed' }),
    })
    assert.equal((await resolve(creator)).status, 403)
    assert.equal((await resolve(moderator)).status, 204)
    assert.deepEqual((await (await request(reports, { headers: fromApp(admin) })).json()).items, [])

    const { browserSmoke } = await import('./browser-smoke.mjs')
    await browserSmoke(base, { cookie, userId: registered.user.id }, { cookie: otherHeaders.Cookie, userId: otherUserId }, roles)
  }
  // T4: xoá tài khoản phải nhập lại mật khẩu.
  const deleteAccount = body => request('/api/auth/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  assert.equal((await deleteAccount({ confirmation: 'DELETE' })).status, 400)
  assert.equal((await deleteAccount({ confirmation: 'DELETE', password: 'sai-mat-khau' })).status, 400)
  const removed = await deleteAccount({ confirmation: 'DELETE', password: 'smoke-password-123' })
  assert.equal(removed.status, 204, await removed.text())
  assert.equal((await request('/api/generations/outfits')).status, 401)
  console.info('Smoke passed: built UI, auth, uploads, mock try-on, one credit for a replayed request, cross-device closet and outfit titles, private catalog search and account deletion.')
} catch (error) {
  console.error(output)
  throw error
} finally {
  const exited = new Promise(resolve => child.once('exit', resolve))
  child.kill('SIGTERM')
  await Promise.race([exited, delay(5000, undefined, { ref: false })])
  if (child.exitCode === null) { child.kill('SIGKILL'); await exited }
  await rm(directory, { recursive: true, force: true })
}
