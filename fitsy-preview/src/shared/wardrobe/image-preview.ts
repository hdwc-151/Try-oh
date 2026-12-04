import type { WardrobeLanguage } from './ui-language'

export const imagePreviewText = {
  vi: { unavailable: 'Không thể tải ảnh', front: 'Góc trước', back: 'Góc sau', zoom: 'Phóng to ảnh', zoomDialog: 'Xem ảnh phóng to', gallery: 'Xem bộ ảnh', close: 'Đóng', closeViewer: 'Đóng trình xem ảnh' },
  en: { unavailable: 'Could not load image', front: 'Front view', back: 'Back view', zoom: 'Enlarge image', zoomDialog: 'View enlarged image', gallery: 'View outfit photos', close: 'Close', closeViewer: 'Close image viewer' },
  'zh-Hant': { unavailable: '無法載入圖片', front: '正面', back: '背面', zoom: '放大圖片', zoomDialog: '查看放大圖片', gallery: '查看穿搭照片', close: '關閉', closeViewer: '關閉圖片檢視器' },
} satisfies Record<WardrobeLanguage, Record<string, string>>

const isUpload = (path: string) => /^\/uploads\/[^/]+$/.test(path)
const isMockImage = (path: string) => /^\/api\/mock-images\/(?:front|back)\.svg$/.test(path)

/** Use the original through the authenticated API if its signed redirect or thumbnail fails. */
export function uploadProxyUrl(source: string, appUrl: string): string | undefined {
  try {
    const base = new URL(appUrl)
    const url = new URL(source, base)
    if (url.origin !== base.origin || !isUpload(url.pathname)) return undefined
    const proxy = new URL(url.pathname, base)
    proxy.searchParams.set('proxy', '1')
    return proxy.href === url.href ? undefined : proxy.href
  } catch {
    return undefined
  }
}

export type ImageWidth = 160 | 320 | 640

export function authenticatedImageSource(source: string, apiUrl: string, token?: string, width?: ImageWidth) {
  try {
    const base = new URL(apiUrl)
    const url = new URL(source, base)
    const ownOrigin = url.origin === base.origin
    const upload = ownOrigin && isUpload(url.pathname)
    const needsToken = upload || (ownOrigin && isMockImage(url.pathname))
    if (upload && width && !url.search) url.searchParams.set('w', String(width))
    return { uri: url.href, headers: needsToken && token ? { Authorization: 'Bearer ' + token } : undefined }
  } catch {
    return undefined
  }
}
