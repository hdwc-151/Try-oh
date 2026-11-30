import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
  : 'playwright')

async function signInContext(browser, base, cookie, userId) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } })
  await context.addInitScript(({ origin, id }) => {
    if (location.origin === origin) localStorage.setItem('fitsy:onboarding:' + id + ':v1', 'complete')
  }, { origin: base, id: userId })
  await context.addCookies(cookie.split('; ').map(pair => {
    const index = pair.indexOf('=')
    return { name: pair.slice(0, index), value: pair.slice(index + 1), url: base, httpOnly: true, sameSite: 'Lax' }
  }))
  return context
}

export async function browserSmoke(base, cookie, userId, roles, creatorCaption) {
  await mkdir('test-results', { recursive: true })
  const browser = await chromium.launch({ headless: true })
  const errors = []
  try {
    const context = await signInContext(browser, base, cookie, userId)
    const page = await context.newPage()
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(base + '/phong-thu', { waitUntil: 'networkidle' })
    await page.locator('#root').waitFor({ state: 'visible' })
    await page.getByRole('main').first().waitFor({ state: 'visible', timeout: 20_000 })
    await page.getByRole('heading', { name: 'Tạo ảnh thử đồ', exact: true }).waitFor()
    await page.screenshot({ path: 'test-results/prototype-desktop.png', fullPage: true, animations: 'disabled' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.screenshot({ path: 'test-results/prototype-mobile-web.png', fullPage: true, animations: 'disabled' })
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false, 'Mobile viewport must not scroll horizontally.')
    await page.goto(base + '/tu-do')
    const closetSearch = page.getByRole('searchbox', { name: 'Tìm trong tủ đồ' })
    await closetSearch.fill('tui deo vai')
    await page.getByRole('button', { name: 'Chọn Túi đeo vai' }).waitFor()
    await page.getByText('1 món phù hợp', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Áo trong', exact: true }).click()
    await page.getByText('0 món phù hợp', { exact: true }).waitFor()
    await page.getByRole('tab', { name: 'Tất cả', exact: true }).click()
    await page.getByText('1 món phù hợp', { exact: true }).waitFor()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false)
    await closetSearch.press('Escape')
    assert.equal(await closetSearch.inputValue(), '')
    await page.getByRole('button', { name: 'Chọn các món tôi có' }).click()
    const closet = await (await context.request.get(base + '/api/starter-closet')).json()
    const selected = [...closet.catalog.filter(i => i.category === 'top').slice(0, 3), closet.catalog.find(i => i.category === 'bottom')]
    for (const item of selected) await page.getByRole('checkbox', { name: item.name, exact: true }).check()
    await page.getByRole('button', { name: 'Lưu vào tài khoản' }).click()
    await page.getByText('Đã lưu các món vào tài khoản.', { exact: true }).waitFor()
    await page.getByText(`Tủ mẫu · ${selected.length}/${closet.catalog.length} món đã chọn`, { exact: true }).waitFor()
    await page.getByText('Thử phối đồ mẫu', { exact: true }).click()
    await page.getByLabel('Giữ món · Quần hoặc váy').check()
    await page.getByRole('button', { name: 'Gợi ý bộ khác' }).click()
    const comparison = page.getByRole('region', { name: 'So sánh hai bộ phối' })
    await comparison.getByText(/^Bộ B ·/).waitFor()
    await comparison.getByRole('button', { name: 'Dùng lại bộ A' }).scrollIntoViewIfNeeded()
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2), false)
    await page.screenshot({ path: 'test-results/user-wardrobe.png', fullPage: true, animations: 'disabled' })
    await comparison.getByRole('button', { name: 'Dùng lại bộ A' }).click()
    await comparison.waitFor({ state: 'detached' })
    await page.goto(base + '/bo-do-cua-toi')
    const outfitSearch = page.getByRole('searchbox', { name: 'Tìm bộ đồ đã lưu' })
    await outfitSearch.fill('ao so mi')
    await page.getByText('2 bộ phù hợp', { exact: true }).waitFor()
    await page.getByRole('button', { name: 'Xóa từ khóa' }).click()
    assert.equal(await outfitSearch.inputValue(), '')
    await page.getByText('Chia sẻ bình chọn A/B', { exact: true }).click()
    for (const n of [1,2]) await page.getByRole('button', { name: 'Chọn outfit ' + n, exact: true }).click()
    await page.getByRole('checkbox', { name: /Cho bất kỳ ai/ }).check()
    const [created] = await Promise.all([
      page.waitForResponse(response => new URL(response.url()).pathname === '/api/shared-polls' && response.request().method() === 'POST'),
      page.getByRole('button', { name: 'Tạo liên kết' }).click(),
    ])
    assert.equal(created.status(), 201, await created.text())
    const link = page.getByRole('link', { name: /Bình chọn ·/ })
    await link.waitFor()
    const guest = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const ballot = await guest.newPage()
    ballot.on('pageerror', error => errors.push(error.message))
    await ballot.goto(new URL(await link.getAttribute('href'), base).href)
    await ballot.getByRole('img', { name: 'Outfit A' }).waitFor()
    await ballot.waitForFunction(() => [...document.querySelectorAll('main img')].filter(img => img.complete && img.naturalWidth > 0).length === 2)
    await ballot.getByRole('button', { name: /Bộ A/ }).click()
    await ballot.getByText(/Đã ghi nhận bộ A/).waitFor()
    await ballot.getByLabel('Góp ý thêm').selectOption('fit')
    await ballot.getByText('Hợp phom · 1').waitFor()
    await ballot.screenshot({ path: 'test-results/guest-poll.png', fullPage: true, animations: 'disabled' })
    await page.getByRole('button', { name: 'Thu hồi' }).click()
    await link.waitFor({ state: 'detached' })
    await ballot.reload()
    await ballot.getByText('Liên kết bình chọn không còn khả dụng.', { exact: true }).waitFor()
    await guest.close()
    assert.equal((await context.request.get(base+'/api/admin/summary')).status(), 403)
    for (const account of roles) {
      const roleContext = await signInContext(browser, base, account.cookie, account.id)
      const rolePage = await roleContext.newPage()
      rolePage.on('pageerror', error => errors.push(error.message))
      const isStaff = account.role === 'admin' || account.role === 'moderator'
      const identity = await (await roleContext.request.get(base+'/api/auth/me')).json()
      assert.equal(identity.user.role, account.role)
      assert.equal((await roleContext.request.get(base+'/api/admin/summary')).status(), isStaff ? 200 : 403)
      await rolePage.goto(base + (isStaff ? '/admin' : '/koc'))
      await rolePage.getByRole('heading', { name: isStaff ? 'Quản trị Try-oh' : 'Không gian KOL/KOC' }).waitFor()
      if (isStaff) await rolePage.getByText('Tổng người dùng', { exact: true }).waitFor()
      else await rolePage.getByRole('article').filter({ hasText: creatorCaption }).getByRole('img', { name: /^Outfit 1/ }).waitFor()
      await rolePage.screenshot({ path: 'test-results/workspace-'+account.role+'.png', fullPage: true, animations: 'disabled' })
      await rolePage.setViewportSize({ width: 390, height: 844 })
      assert.equal(await rolePage.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2), false, account.role)
      await roleContext.close()
    }
    assert.deepEqual(errors, [], 'The built prototype must not have browser runtime errors.')
    await context.close()
  } finally { await browser.close() }
}
