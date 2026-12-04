import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { landingBrowserSmoke } from './landing-browser-smoke.mjs'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
  : 'playwright')

export async function browserSmoke(base, primary, secondary) {
  await mkdir('test-results', { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const errors = []
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
    await context.addInitScript(({ origin, ids }) => {
      if (location.origin === origin) {
        for (const id of ids) localStorage.setItem('fitsy:onboarding:' + id + ':v1', 'complete')
      }
    }, { origin: base, ids: [primary.userId, secondary.userId] })
    const setSession = cookie => context.addCookies(cookie.split('; ').map(pair => {
      const index = pair.indexOf('=')
      return { name: pair.slice(0, index), value: pair.slice(index + 1), url: base, httpOnly: true, sameSite: 'Lax' }
    }))
    await setSession(primary.cookie)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base + '/phong-thu', { waitUntil: 'networkidle' })
    await page.locator('#root').waitFor({ state: 'visible' })
    await page.getByRole('main').first().waitFor({ state: 'visible', timeout: 20_000 })
    await page.getByRole('heading', { name: 'Tạo ảnh thử đồ', exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/prototype-desktop.png', fullPage: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'test-results/prototype-mobile-web.png', fullPage: true })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false, 'Mobile viewport must not scroll horizontally.')
    await page.goto(base + '/tu-do', { waitUntil: 'domcontentloaded' })
    const closetSearch = page.getByRole('searchbox', { name: 'Tìm trong tủ đồ' })
    await closetSearch.fill('tui deo vai')
    await page.getByRole('button', { name: 'Chọn Túi đeo vai' }).waitFor()
    await page.getByText('1 món phù hợp', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Áo trong', exact: true }).click()
    await page.getByText('0 món phù hợp', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Tất cả', exact: true }).click()
    await page.getByText('1 món phù hợp', { exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/closet-search-mobile.png', fullPage: true })
    await closetSearch.press('Escape')
    assert.equal(await closetSearch.inputValue(), '')

    const openPhotoPicker = async () => {
      await page.getByRole('button', { name: 'Thêm áo trong', exact: true }).click()
      const picker = page.getByRole('region', { name: 'Thêm nhiều ảnh' })
      await picker.locator('button:not([disabled])').filter({ hasText: 'Chọn nhiều ảnh' }).waitFor()
      return picker
    }
    const closePhotoPicker = () => page.getByRole('button', { name: 'Đóng', exact: true }).click()
    const picker = await openPhotoPicker()
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADElEQVR42mP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64')
    await picker.getByLabel('Tệp ảnh chờ').setInputFiles(['ao-trang.png', 'ao-den.png'].map(name => ({
      name, mimeType: 'image/png', buffer: image,
    })))
    await picker.getByText('1 ảnh chờ. Tiếp theo là ao-den.png.').waitFor()
    await closePhotoPicker()
    await page.reload({ waitUntil: 'domcontentloaded' })
    await openPhotoPicker()
    await picker.getByText('Đã mở lại ảnh chờ trên thiết bị này.').waitFor()
    await picker.getByText('1 ảnh chờ. Tiếp theo là ao-den.png.').waitFor()
    await picker.screenshot({ path: 'test-results/wardrobe-photos-mobile.png' })

    await context.clearCookies()
    await setSession(secondary.cookie)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await openPhotoPicker()
    assert.equal(await picker.getByRole('button', { name: 'Xóa ảnh chờ' }).count(), 0)
    await context.clearCookies()
    await setSession(primary.cookie)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await openPhotoPicker()
    await picker.getByRole('button', { name: 'Xóa ảnh chờ' }).click()
    await closePhotoPicker()
    await openPhotoPicker()
    assert.equal(await picker.getByRole('button', { name: 'Xóa ảnh chờ' }).count(), 0)
    await closePhotoPicker()

    await page.setViewportSize({ width: 1440, height: 1000 })
    await page.goto(base + '/bo-do-cua-toi', { waitUntil: 'domcontentloaded' })
    const outfitSearch = page.getByRole('searchbox', { name: 'Tìm bộ đồ đã lưu' })
    await outfitSearch.fill('ao so mi')
    await page.getByText('1 bộ phù hợp', { exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/outfit-search-desktop.png', fullPage: true })
    const expectLoaded = async (locator, count) => {
      await locator.first().waitFor({ state: 'visible' })
      assert.equal(await locator.count(), count)
      for (const image of await locator.all()) {
        await image.scrollIntoViewIfNeeded()
        const dimensions = await image.evaluate(async item => {
          await item.decode()
          return [item.naturalWidth, item.naturalHeight, item.clientWidth, item.clientHeight]
        })
        assert(dimensions.every(size => size > 0), 'Outfit photo must decode and have a visible frame.')
      }
    }
    const galleryTrigger = page.getByRole('button', { name: /^Xem bộ ảnh:/ })
    const gallery = page.getByRole('dialog', { name: 'Xem bộ ảnh' })
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      await expectLoaded(page.locator('article').filter({ has: galleryTrigger }).locator('img'), 2)
      await galleryTrigger.press('Enter')
      await expectLoaded(gallery.locator('img'), 2)
      assert.equal(await gallery.evaluate(el => el.scrollWidth > el.clientWidth + 2), false)
      for (const angle of ['Góc trước', 'Góc sau']) {
        await gallery.getByRole('button', { name: `Phóng to ảnh (${angle})` }).click()
        const zoom = page.getByRole('dialog', { name: 'Xem ảnh phóng to' })
        await expectLoaded(zoom.locator('img'), 1)
        await page.keyboard.press('Escape')
        await zoom.waitFor({ state: 'hidden' })
        assert(await gallery.isVisible(), 'Closing zoom must keep the outfit gallery open.')
      }
      if (width === 390) await gallery.screenshot({ path: 'test-results/outfit-gallery-mobile.png' })
      await page.keyboard.press('Escape')
      await gallery.waitFor({ state: 'hidden' })
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false)
    }
    await page.getByRole('button', { name: /^Chỉnh sửa Bộ thử/ }).click()
    await expectLoaded(page.getByRole('dialog').locator('img'), 2)
    await page.keyboard.press('Escape')
    const originalTheme = await page.evaluate(() => localStorage.getItem('fitsy:theme'))
    await page.evaluate(() => localStorage.setItem('fitsy:theme', 'dark'))
    await page.reload({ waitUntil: 'domcontentloaded' })
    await galleryTrigger.click()
    await expectLoaded(gallery.locator('img'), 2)
    assert(await page.locator('html.dark').count())
    await gallery.screenshot({ path: 'test-results/outfit-gallery-dark.png' })
    await page.evaluate(theme => theme ? localStorage.setItem('fitsy:theme', theme) : localStorage.removeItem('fitsy:theme'), originalTheme)
    assert.deepEqual(errors, [], 'The built prototype must not have browser runtime errors.')
    await context.close()
    await landingBrowserSmoke(browser, base)
  } finally { await browser.close() }
}
