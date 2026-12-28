import type { RequestHandler } from 'express'

const originOf = (value: string | undefined): URL | null => {
  try {
    return value ? new URL(value) : null
  } catch {
    return null
  }
}

/**
 * Đã có tên miền riêng (APP_BASE_URL) thì mở trang web bằng địa chỉ *.onrender.com sẽ chuyển sang tên miền đó.
 * Chỉ chuyển khi trình duyệt mở một trang: app mobile vẫn gọi API và tải ảnh qua địa chỉ cũ.
 * Dùng 302 chứ không 301: trình duyệt nhớ 301 rất lâu, đổi lại tên miền sẽ khó gỡ.
 */
export function redirectToAppDomain(appBaseUrl: string, platformUrl: string | undefined): RequestHandler {
  const target = originOf(appBaseUrl)
  const platform = originOf(platformUrl)
  if (!target || !platform || target.host === platform.host) return (_request, _response, next) => next()
  return (request, response, next) => {
    const opensPage = (request.method === 'GET' || request.method === 'HEAD')
      && request.get('host')?.toLowerCase() === platform.host
      && request.get('accept')?.includes('text/html')
      && request.originalUrl.startsWith('/')
      && !/^\/(api|uploads)(\/|$)/i.test(request.path)
    if (!opensPage) { next(); return }
    response.setHeader('Cache-Control', 'no-store')
    // Nối chuỗi thay vì new URL(path, target): đường dẫn "//trang-khac" sẽ thành địa chỉ của trang khác.
    response.redirect(302, target.origin + request.originalUrl)
  }
}
