import { randomBytes } from 'node:crypto'
import type { Response } from 'express'

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, char => HTML_ESCAPES[char]!)

/**
 * Android form of a deep link (`fitsy://x` or Expo Go's `exp://host:8081/--/x`).
 * Chrome Custom Tabs may silently drop a server redirect to a custom scheme, but they
 * hand an `intent://` link to the app it names.
 */
export const androidIntentUrl = (deepLink: string): string | null => {
  const match = /^([a-z][a-z0-9+.-]*):\/\/([^#]*)$/i.exec(deepLink)
  if (!match) return null
  // Nêu rõ package để app khác cũng đăng ký fitsy:// không nhận được mã đăng nhập.
  const target = match[1]!.toLowerCase() === 'fitsy' ? 'package=vn.fitsy.app;' : ''
  return `intent://${match[2]}#Intent;scheme=${match[1]};${target}end`
}

/**
 * Ends the mobile Google sign-in with a page instead of a bare redirect to the app.
 * The page opens the app itself and keeps a button for when the browser refuses to
 * leave without a tap. `deepLink` was already checked against MOBILE_AUTH_REDIRECT_URLS.
 */
export const sendMobileReturnPage = (response: Response, deepLink: string, signedIn: boolean) => {
  const nonce = randomBytes(16).toString('base64')
  const target = JSON.stringify({ deepLink, intent: androidIntentUrl(deepLink) }).replace(/</g, '\\u003c')
  const title = signedIn ? 'Đăng nhập thành công' : 'Chưa đăng nhập được'
  const detail = signedIn ? 'Đang mở lại ứng dụng Fitsy…' : 'Quay lại ứng dụng Fitsy để thử lại.'
  response.status(200)
  // The page carries a one-time code: never cache it or leak it in a Referer.
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('Referrer-Policy', 'no-referrer')
  response.setHeader(
    'Content-Security-Policy',
    `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  )
  response.type('html').send(`<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
  body{margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,sans-serif;background:#faf7f2;color:#1a1f3d;text-align:center}
  main{padding:24px;max-width:360px}
  h1{font-size:20px;margin:0 0 8px}
  p{margin:0 0 24px;color:#5b6070}
  a{display:block;padding:14px 20px;border-radius:999px;background:#1a1f3d;color:#fff;text-decoration:none;font-weight:600}
</style>
</head>
<body>
<main>
  <h1>${escapeHtml(title)}</h1>
  <p>${escapeHtml(detail)}</p>
  <a id="open-app" href="${escapeHtml(deepLink)}">Quay lại ứng dụng</a>
</main>
<script nonce="${nonce}">
  const target = ${target};
  const link = target.intent && /Android/i.test(navigator.userAgent) ? target.intent : target.deepLink;
  document.getElementById('open-app').href = link;
  window.location.replace(link);
</script>
</body>
</html>`)
}
