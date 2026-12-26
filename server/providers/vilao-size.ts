const SIZE_ERROR_PATTERN = /\bsizes?\b|kích thước|aspect|resolution/i

/**
 * Các cách ghi cỡ ảnh để thử lần lượt. Mỗi seller trên Vilao nhận một kiểu, kể cả khi cùng tên model:
 * đa số nhận cỡ pixel, còn Grok và seller dw, vtrg nhận tỉ lệ.
 */
export function vilaoSizes(model: string, aspectRatio: string): string[] {
  const [width, height] = aspectRatio.split(':').map(Number)
  const value = width! / height!
  const square = value >= 0.9
  const pixels = square ? '1024x1024' : '1024x1536'
  const ratio = square ? '1:1' : value < 0.65 ? '9:16' : '3:4'
  return /^(dw|vtrg)\/|grok/i.test(model) ? [ratio, pixels, 'auto'] : [pixels, ratio, 'auto']
}

/** Gửi với cỡ đầu tiên; chỉ khi seller từ chối vì cỡ ảnh (chưa tạo ảnh, không mất tiền) mới thử cỡ kế tiếp. */
export async function sendWithVilaoSize(sizes: string[], send: (size: string) => Promise<Response>): Promise<Response> {
  for (const size of sizes.slice(0, -1)) {
    const response = await send(size)
    if (response.status !== 400 && response.status !== 422) return response
    if (!SIZE_ERROR_PATTERN.test(await response.clone().text())) return response
    console.warn(`[Vilao] Cỡ ảnh ${size} bị từ chối, thử cỡ khác`)
  }
  return send(sizes.at(-1)!)
}
