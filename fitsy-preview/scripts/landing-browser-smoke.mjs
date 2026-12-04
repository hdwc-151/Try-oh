import assert from 'node:assert/strict'

export async function landingBrowserSmoke(browser, base) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    const footer = page.locator('#page-footer')
    const language = footer.getByRole('combobox')
    const board = page.locator('#mix-preview')
    const top = board.locator('[data-mix-slot="top"]')
    assert.equal(await page.title(), 'Fitsy Tủ đồ số')
    await page.getByRole('heading', { name: /Phòng thử đồ ảo/i }).waitFor()

    await language.selectOption('en')
    await page.getByRole('heading', { name: 'Style the sample wardrobe' }).waitFor()
    const polo = board.getByRole('button', { name: 'Beige polo shirt', exact: true })
    assert.equal(await polo.getAttribute('draggable'), 'true')
    await polo.dragTo(top)
    await top.getByRole('button', { name: 'Keep Beige polo shirt' }).click()
    await board.getByRole('combobox', { name: 'Suggestion style' }).selectOption('creative')
    await board.getByRole('button', { name: 'Suggest another outfit' }).click()
    assert.equal(await top.getByRole('button', { name: 'Unlock Beige polo shirt' }).getAttribute('aria-pressed'), 'true')
    await board.getByRole('button', { name: 'Restore the previous outfit' }).click()
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
    await page.screenshot({ path: 'test-results/landing-desktop.png', fullPage: true })

    for (const [locale, heading] of [
      ['vi', 'Thử phối với tủ đồ mẫu'],
      ['en', 'Style the sample wardrobe'],
      ['zh-Hant', '試搭範例衣櫃'],
    ]) {
      await language.selectOption(locale)
      await board.getByRole('heading', { name: heading }).waitFor()
      assert.equal(await page.locator('html').getAttribute('lang'), locale)
      for (const width of [320, 390, 768, 1440]) {
        await page.setViewportSize({ width, height: 844 })
        assert(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
          'Landing contents must fit the viewport at every tested width and language.')
      }
    }
    await page.reload({ waitUntil: 'domcontentloaded' })
    await board.getByRole('heading', { name: '試搭範例衣櫃' }).waitFor()
    assert.equal(await language.inputValue(), 'zh-Hant')
    await page.getByRole('switch', { name: '深色模式' }).click()
    assert.equal(await page.locator('.fitsy-landing').getAttribute('data-night'), 'true')
    assert.deepEqual(errors, [])
  } finally { await context.close() }

  const touch = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true, hasTouch: true, reducedMotion: 'reduce',
  })
  try {
    const page = await touch.newPage()
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    const board = page.locator('#mix-preview')
    const top = board.locator('[data-mix-slot="top"]')
    const polo = board.getByRole('button', { name: /polo/i, exact: false }).first()
    assert.equal(await polo.getAttribute('draggable'), 'false')
    await polo.tap()
    await top.getByRole('button', { name: /giữ.*polo/i }).waitFor()
    await board.screenshot({ path: 'test-results/landing-mobile-mix.png' })
  } finally { await touch.close() }
}
