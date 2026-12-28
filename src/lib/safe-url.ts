/** T1: chỉ cho mở link http/https hoặc đường dẫn trong site (chặn javascript:, data:… nếu dữ liệu sản phẩm bị sửa). */
export function safeExternalHref(value: string | null | undefined): string | undefined {
  if (!value) return undefined
  try {
    const url = new URL(value, window.location.origin)
    return url.protocol === 'https:' || url.protocol === 'http:' ? value : undefined
  } catch {
    return undefined
  }
}
