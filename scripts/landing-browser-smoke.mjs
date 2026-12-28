import assert from 'node:assert/strict'

const fitsWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)

/** Công tắc "Trang giới thiệu" mặc định tắt: bật riêng cho trình duyệt thử để landing vẫn được kiểm. */
const enableLanding = context => context.route('**/api/config', async route => {
  const response = await route.fetch()
  const config = await response.json()
  await route.fulfill({ status: response.status(), json: { ...config, features: { ...config.features, landing: true } } })
})

/** Trang landing: chọn bộ, phối theo nhiệt độ, đổi ngôn ngữ vi/en, giao diện tối, không tràn ngang. */
export async function landingBrowserSmoke(browser, base) {
  const guest = await browser.newContext()
  try {
    const page = await guest.newPage()
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.getByRole('tab', { name: 'Đăng nhập' }).waitFor()
    assert.equal(await page.locator('.fitsy-landing').count(), 0, 'The landing page must stay hidden while its switch is off.')
  } finally { await guest.close() }

  // Giảm chuyển động: mọi phần đứng yên ở trạng thái cuối, không phụ thuộc vị trí cuộn trang.
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, reducedMotion: 'reduce' })
  try {
    await enableLanding(context)
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('console', message => { if (message.text().startsWith('Landing: tắt cảnh 3D')) errors.push(message.text()) })
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    assert.match(await page.title(), /Try-oh/)
    await page.getByRole('heading', { name: 'Try-oh, phòng thử đồ ảo' }).waitFor()

    await page.getByRole('button', { name: 'Bộ tiếp theo' }).click()
    await page.getByText('Cardigan len kem', { exact: true }).waitFor()

    await page.getByRole('slider', { name: 'Nhiệt độ ngoài trời' }).fill('12')
    await page.getByText('Áo duffle xanh rêu').waitFor()

    // Mã 3D tải riêng khi cuộn tới: đi qua từng phần để lỗi tải lộ ra ở đây.
    for (const [id, chunk] of [['landing-top', 'hero-stage'], ['landing-wardrobe', 'rail-stage'], ['landing-try-on', 'try-on-stage'], ['page-footer', 'curtain-stage']]) {
      await page.locator(`#${id}`).scrollIntoViewIfNeeded()
      await page.waitForFunction(name => performance.getEntriesByType('resource').some(entry => entry.name.includes(name)), chunk)
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: 'test-results/landing-desktop.png', fullPage: true })

    const language = page.locator('#page-footer').getByRole('combobox')
    for (const [locale, heading] of [
      ['vi', 'Cả tủ đồ gói gọn trong một không gian'],
      ['en', 'Your whole wardrobe in one place'],
    ]) {
      await language.selectOption(locale)
      await page.getByRole('heading', { name: heading }).waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'), locale)
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        assert(await fitsWidth(page), 'Landing contents must fit the viewport at every tested width and language.')
      }
    }
    // Ngôn ngữ đã chọn được giữ sau khi tải lại.
    await page.reload({ waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Your whole wardrobe in one place' }).waitFor()
    assert.equal(await language.inputValue(), 'en')
    await page.getByRole('switch', { name: 'Dark theme' }).click()
    await page.locator('.fitsy-landing[data-night="true"]').waitFor()
    assert.deepEqual(errors, [])
  } finally { await context.close() }

  const touch = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' })
  try {
    await enableLanding(touch)
    const page = await touch.newPage()
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    await page.getByRole('heading', { name: 'Try-oh, phòng thử đồ ảo' }).waitFor()
    assert(await fitsWidth(page), 'Landing must not scroll horizontally on a phone.')
    await page.getByRole('button', { name: 'Bộ tiếp theo' }).tap()
    await page.getByRole('list', { name: 'Cardigan kem và quần nâu' }).waitFor()
    await page.screenshot({ path: 'test-results/landing-mobile.png', fullPage: true })
  } finally { await touch.close() }
}
