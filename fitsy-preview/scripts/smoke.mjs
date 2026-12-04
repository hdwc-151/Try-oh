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

const socket = createServer()
await new Promise(resolve => socket.listen(0, '127.0.0.1', resolve))
const port = socket.address().port
await new Promise(resolve => socket.close(resolve))
const directory = await mkdtemp(path.join(tmpdir(), 'fitsy-smoke-'))
const base = 'http://127.0.0.1:' + port
const child = spawn(process.execPath, ['dist-server/index.js'], {
  env: { ...process.env, NODE_ENV: 'production', ALLOW_LOCAL_BACKENDS: 'true', HOST: '127.0.0.1', PORT: String(port), APP_BASE_URL: base, DATA_DIR: directory, PERSISTENCE_BACKEND: 'sqlite', AUTH_BACKEND: 'local', IMAGE_STORAGE: 'local', IMAGE_PROVIDER: 'mock', MOCK_DELAY_MS: '0', COOKIE_SECURE: 'false', GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', PAYOS_API_KEY: '', MOMO_SECRET_KEY: '', AI_DAILY_REQUEST_LIMIT: '' },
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
  garment.set('name', 'Áo sơ mi sọc hồng')
  garment.set('category', 'tops')
  const shirt = new Blob([await sharp('public/showcase/runway/items/01-shirt.webp').png().toBuffer()], { type: 'image/png' })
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
  const closet = await (await request('/api/starter-closet')).json()
  const tops = closet.catalog.filter(item => item.category === 'top')
  const bottoms = closet.catalog.filter(item => item.category === 'bottom')
  const initialIds = [tops[0].id, tops[1].id, bottoms[0].id, bottoms[1].id]
  const webWrite = await request('/api/starter-closet', json('PUT', { itemIds: initialIds, revision: closet.revision }))
  assert.equal(webWrite.status, 200)
  const appRead = await (await request('/api/starter-closet', { headers: appHeaders })).json()
  assert.deepEqual(appRead.itemIds, initialIds)
  const appIds = [...initialIds.slice(0, 3), bottoms[2].id]
  const staleWrite = await request('/api/starter-closet', json('PUT', { itemIds: appIds, revision: closet.revision }, appHeaders))
  assert.equal(staleWrite.status, 409)
  const appWrite = await request('/api/starter-closet', json('PUT', { itemIds: appIds, revision: appRead.revision }, appHeaders))
  assert.equal(appWrite.status, 200)
  assert.deepEqual((await (await request('/api/starter-closet')).json()).itemIds, appIds)
  const previewInput = { itemIds: [tops[0].id, bottoms[0].id], lockedIds: [tops[0].id], mode: 'creative', suggest: true }
  const appPreview = await request('/api/starter-closet/preview', json('POST', previewInput, appHeaders))
  assert.equal(appPreview.status, 200)
  const proposed = await appPreview.json()
  assert.equal(proposed.changed, true)
  assert(proposed.itemIds.includes(tops[0].id))
  assert.deepEqual(await (await request('/api/starter-closet/preview', json('POST', previewInput))).json(), proposed)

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
  assert.deepEqual((await (await request('/api/starter-closet', { headers: otherHeaders })).json()).itemIds, [])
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
    const back = await request('/api/generations/angles/back', json('POST', {
      garmentIds: [garmentData.id], privacyConfirmed: true,
    }, { 'Idempotency-Key': randomUUID() }))
    assert.equal(back.status, 200, await back.clone().text())
    for (const angle of [firstBody, await back.json()]) {
      const photo = await request(angle.imageUrl, { headers: appHeaders })
      assert.equal(photo.status, 200)
      assert.match(photo.headers.get('content-type'), /image\//)
    }
    const { browserSmoke } = await import('./browser-smoke.mjs')
    await browserSmoke(base, { cookie, userId: registered.user.id }, { cookie: otherHeaders.Cookie, userId: otherUserId })
  }
  const removed = await request('/api/auth/account', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirmation: 'DELETE' }) })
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
