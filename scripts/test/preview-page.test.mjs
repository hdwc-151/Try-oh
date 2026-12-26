import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

test('Try-oh HTML test page links to the app and covers the main smoke flows', async () => {
  const html = await readFile(new URL('../../public/try-oh-test.html', import.meta.url), 'utf8')

  assert.match(html, /<title>Try-oh \| Kiểm thử web<\/title>/)
  assert.match(html, /href="\/">Mở ứng dụng Try-oh<\/a>/)
  assert.match(html, /Luồng người dùng/)
  assert.match(html, /Luồng theo vai trò/)
  assert.match(html, /ảnh mặt trước, mặt sau/)
  assert.doesNotMatch(html, /<script\b/i)
})
