import type { NextFunction, Request, Response } from 'express'
import { SHOP_IMAGE_HOSTS } from '../shop/product-input.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

const trustedImageOrigins = (): string[] => {
  const origins = new Set<string>()
  const accountId = process.env.R2_ACCOUNT_ID?.trim()
  const bucket = process.env.R2_BUCKET?.trim()
  if (accountId && /^[a-zA-Z0-9]+$/.test(accountId)) {
    // The AWS SDK signs virtual-hosted URLs (https://<bucket>.<account>.r2...),
    // and CSP host sources match exact hosts, so the bucket host must be listed.
    if (bucket && /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) {
      origins.add(`https://${bucket}.${accountId}.r2.cloudflarestorage.com`)
    }
    // Path-style endpoint, kept for clients configured with forcePathStyle.
    origins.add(`https://${accountId}.r2.cloudflarestorage.com`)
  }
  const publicUrl = process.env.IMAGE_STORAGE === 'supabase'
    ? process.env.SUPABASE_URL?.trim() : process.env.R2_PUBLIC_URL?.trim()
  if (publicUrl) {
    try {
      const parsed = new URL(publicUrl)
      if (parsed.protocol === 'https:') origins.add(parsed.origin)
    } catch {
      // Ignore malformed optional origins rather than weakening the CSP.
    }
  }
  return [...origins]
}

// Live camera try-on streams video over WebRTC to Decart. Its media servers are
// announced at connect time, so their hosts are matched by wildcard. Overridable
// with LIVE_PREVIEW_CONNECT_ORIGINS (space separated) if Decart moves them.
const DEFAULT_LIVE_PREVIEW_ORIGINS = 'https://api.decart.ai wss://api.decart.ai https://*.decart.ai wss://*.decart.ai https://*.livekit.cloud wss://*.livekit.cloud'
const livePreviewEnabled = () => Boolean(process.env.DECART_API_KEY?.trim())
const livePreviewOrigins = () => (process.env.LIVE_PREVIEW_CONNECT_ORIGINS?.trim() || DEFAULT_LIVE_PREVIEW_ORIGINS)
  .split(/\s+/).filter(origin => /^(https|wss):\/\/[a-z0-9*.-]+(:\d+)?$/i.test(origin)).join(' ')

// Trình duyệt gửi lỗi thẳng tới máy ingest của Sentry (host trong DSN). Chỉ mở đúng origin
// đó khi DSN là URL https hợp lệ; giá trị sai bị bỏ qua thay vì nới lỏng CSP.
const errorReportingOrigin = (): string | undefined => {
  const dsn = [process.env.VITE_SENTRY_DSN, process.env.SENTRY_DSN].map(value => value?.trim()).find(Boolean)
  if (!dsn) return undefined
  try {
    const parsed = new URL(dsn)
    if (parsed.protocol !== 'https:' || !/^[a-z0-9.-]+$/i.test(parsed.hostname)) return undefined
    return parsed.origin
  } catch {
    return undefined
  }
}

// Ảnh người mẫu ở mục trưng bày của trang giới thiệu (TryOnMuseumShowcase) lấy từ Unsplash.
const LANDING_IMAGE_ORIGIN = 'https://images.unsplash.com'
// Ảnh sản phẩm cửa hàng affiliate nằm trên CDN của Shopee.
const SHOP_IMAGE_ORIGINS = SHOP_IMAGE_HOSTS.map(host => `https://${host}`).join(' ')

export const setSecurityHeaders =(_request: Request, response: Response, next: NextFunction) => {
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.setHeader('X-Frame-Options', 'DENY')
  response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  const livePreview = livePreviewEnabled()
  // The camera is only ever needed by the live try-on, and only on this origin.
  response.setHeader('Permissions-Policy', `camera=(${livePreview ? 'self' : ''}), microphone=(), geolocation=(self)`)
  response.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  // Render terminates TLS in front of the app; tell browsers to never downgrade.
  if (process.env.NODE_ENV === 'production') {
    response.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains')
  }
  // Vite development injects its React Refresh/HMR bootstrap at runtime.
  // A production CSP blocks that bootstrap and leaves the dev page blank, so
  // keep the strict policy on built deployments only.
  if (process.env.NODE_ENV === 'production') {
    const imageOrigins = trustedImageOrigins().join(' ')
    const sentryOrigin = errorReportingOrigin()
    response.setHeader(
      'Content-Security-Policy',
      `default-src 'self'; base-uri 'self'; frame-ancestors 'none'; object-src 'none'; img-src 'self' data: blob:${imageOrigins ? ` ${imageOrigins}` : ''} ${LANDING_IMAGE_ORIGIN} ${SHOP_IMAGE_ORIGINS}; media-src 'self' blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com data:; connect-src 'self' https://staticimgly.com https://api.open-meteo.com${sentryOrigin ? ` ${sentryOrigin}` : ''}${livePreview ? ` ${livePreviewOrigins()}` : ''}; worker-src 'self' blob:; form-action 'self'`,
    )
  }
  next()
}

/**
 * Cookie-authenticated mutations must carry a header that a cross-site HTML form
 * cannot add. CORS remains disabled, so hostile origins cannot preflight it.
 */
export const requireMutationHeader = (request: Request, response: Response, next: NextFunction) => {
  if (SAFE_METHODS.has(request.method) || request.get('x-fitting-room-request') === '1') {
    next()
    return
  }
  response.status(403).json({
    message: 'Yêu cầu thay đổi dữ liệu không hợp lệ. Vui lòng tải lại trang.',
    code: 'csrf_check_failed',
  })
}
