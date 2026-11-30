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
  env: { ...process.env, NODE_ENV: 'production', ALLOW_LOCAL_BACKENDS: 'true', HOST: '127.0.0.1', PORT: String(port), APP_BASE_URL: base, DATA_DIR: directory, PERSISTENCE_BACKEND: 'sqlite', AUTH_BACKEND: 'local', IMAGE_STORAGE: 'local', IMAGE_PROVIDER: 'mock', MOCK_DELAY_MS: '0', COOKIE_SECURE: 'false', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', PAYOS_API_KEY: '', MOMO_SECRET_KEY: '', AI_DAILY_REQUEST_LIMIT: '' },
  stdio: ['ignore', 'pipe', 'pipe'],
})
let output = ''
child.stdout.on('data', chunk => { output += chunk })
child.stderr.on('data', chunk => { output += chunk })
let cookie = ''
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
  garment.set('name', 'Áo sơ mi xanh')
  garment.set('category', 'tops')
  garment.set('frontOriginal', photo(), 'shirt.png')
  garment.set('frontProcessed', photo(), 'shirt-processed.png')
  const uploadedGarment = await request('/api/garments', { method: 'POST', body: garment })
  assert.equal(uploadedGarment.status, 201)
  const garmentData = await uploadedGarment.json()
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

  garment.set('name', 'Túi đeo vai')
  garment.set('category', 'accessories')
  const accessory = await request('/api/garments', { method: 'POST', body: garment })
  assert.equal(accessory.status, 201)
  const bag = await accessory.json()
  const tokenPrefix = 'fitting_room_session='
  const token = cookie.split('; ').find(value => value.startsWith(tokenPrefix))
  assert(token)
  const appHeaders = { Cookie: '', Authorization: 'Bearer ' + decodeURIComponent(token.slice(tokenPrefix.length)) }
  const clothesSearch = '/api/garments?q=ao+so+mi&limit=1'
  const clothes = await request(clothesSearch, { headers: appHeaders })
  assert.equal(clothes.headers.get('Cache-Control'), 'private, no-store')
  const foundClothes = await clothes.json()
  assert.deepEqual(foundClothes.items.map(item => item.id), [garmentData.id])
  assert.equal(foundClothes.total, 1)
  assert.equal(foundClothes.nextOffset, null)
  const foundBag = await (await request('/api/garments?q=phu+kien&category=accessories')).json()
  assert.deepEqual(foundBag.items.map(item => item.id), [bag.id])
  assert.equal((await (await request('/api/garments?q=tui&category=tops')).json()).total, 0)

  const outfitSearch = '/api/generations/outfits?q=ao+so+mi&limit=1'
  assert.equal((await (await request(outfitSearch, { headers: appHeaders })).json()).items[0].id, outfits.items[0].id)
  assert.equal((await (await request(outfitSearch + '&angle=complete')).json()).total, 0)
  const title = await request('/api/generations/outfits/' + outfits.items[0].id + '/title', {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: 'Bộ đi làm' }),
  })
  assert.equal(title.status, 200)
  assert.equal((await (await request('/api/generations/outfits?q=di+lam', { headers: appHeaders })).json()).total, 1)
  assert.equal((await request('/api/garments?q=' + 'x'.repeat(97))).status, 400)
  assert.equal((await request(clothesSearch, { headers: { Cookie: '' } })).status, 401)

  const otherAccount = await request('/api/auth/register', {
    method: 'POST', headers: { Cookie: '', 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'search-isolation@smoke.invalid', displayName: 'Search isolation', password: 'smoke-password-123' }),
  })
  assert.equal(otherAccount.status, 201)
  const otherHeaders = { Cookie: otherAccount.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') }
  assert.deepEqual((await (await request(clothesSearch, { headers: otherHeaders })).json()).items, [])
  assert.deepEqual((await (await request(outfitSearch, { headers: otherHeaders })).json()).items, [])

  if (process.argv.includes('--browser')) {
    const { browserSmoke } = await import('./browser-smoke.mjs')
    garment.set('name', 'Áo khoác nhẹ')
    garment.set('category', 'outerwear')
    const jacket = await request('/api/garments', { method: 'POST', body: garment })
    assert.equal(jacket.status, 201)
    const jacketData = await jacket.json()
    const otherOutfit = await request('/api/generations/angles/front', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
      body: JSON.stringify({ garmentIds: [garmentData.id, jacketData.id], privacyConfirmed: true }),
    })
    assert.equal(otherOutfit.status, 200)
    assert.notEqual((await otherOutfit.json()).imageUrl, firstBody.imageUrl)
    const roles = []
    // These accounts and their roles exist only in the temporary smoke database.
    const fixtures = new Database(path.join(directory, 'fitting-room.sqlite'), { fileMustExist: true })
    try {
      for (const role of ['koc', 'moderator', 'admin']) {
        const account = await request('/api/auth/register', {
          method: 'POST', headers: { Cookie: '', 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: role+'@smoke.invalid', displayName: 'Smoke '+role, password: 'smoke-password-123' }),
        })
        const data = await account.json()
        assert.equal(account.status, 201, JSON.stringify(data))
        assert.equal(fixtures.prepare('UPDATE users SET role=? WHERE id=?').run(role, data.user.id).changes, 1)
        const cookies = account.headers.getSetCookie().map(v => v.split(';')[0])
        const token = cookies.find(value => value.startsWith('fitting_room_session='))?.slice('fitting_room_session='.length)
        assert(token, 'A role fixture must have a local auth session.')
        roles.push({ role, id: data.user.id, cookie: cookies.join('; '), token: decodeURIComponent(token) })
      }
    } finally { fixtures.close() }
    const creator = roles.find(account => account.role === 'koc')
    const moderator = roles.find(account => account.role === 'moderator')
    const admin = roles.find(account => account.role === 'admin')
    const fromApp = account => ({ Cookie: '', Authorization: `Bearer ${account.token}` })
    const caption = 'Outfit đăng từ app'
    const post = new FormData()
    post.set('images', photo(), 'outfit.png')
    post.set('kind', 'post')
    post.set('caption', caption)
    post.set('visibility', 'public')
    const published = await request('/api/social/publish', { method: 'POST', headers: fromApp(creator), body: post })
    assert.equal(published.status, 200, await published.text())

    const reason = 'Báo cáo kiểm thử từ web'
    const reported = await request('/api/social/report', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetId: creator.id, reason }),
    })
    assert.equal(reported.status, 200, await reported.text())
    const reports = '/api/admin/moderation/reports'
    const queue = await request(reports, { headers: fromApp(moderator) })
    assert.equal(queue.status, 200)
    const report = (await queue.json()).items.find(item => item.reason === reason)
    assert(report, 'The web report must appear in the app queue.')
    const resolve = account => request(`${reports}/${report.id}`, {
      method: 'POST', headers: { ...fromApp(account), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'dismissed' }),
    })
    assert.equal((await resolve(creator)).status, 403)
    assert.equal((await resolve(moderator)).status, 204)
    const after = await request(reports, { headers: { Cookie: admin.cookie } })
    assert.equal(after.status, 200)
    assert.deepEqual((await after.json()).items, [])
    await browserSmoke(base, cookie, registered.user.id, roles, caption)
  }
  const removed = await request('/api/auth/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmation: 'DELETE' }) })
  assert.equal(removed.status, 204, await removed.text())
  assert.equal((await request('/api/generations/outfits')).status, 401)
  console.info('Smoke passed: built UI, auth, uploads, mock try-on, one credit for a replayed request, outfit history, private search and account deletion.')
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
