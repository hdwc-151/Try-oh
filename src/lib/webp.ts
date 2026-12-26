/**
 * Bỏ hồ sơ màu mà Chrome tự gắn vào WebP xuất từ canvas. Canvas mặc định là sRGB nên màu không đổi, còn máy chủ
 * chỉ cất thẳng WebP thuần điểm ảnh, có thêm phần nào khác là nó nén lại.
 */
export async function withoutColorProfile(blob: Blob): Promise<Blob> {
  if (blob.type !== 'image/webp') return blob
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const view = new DataView(bytes.buffer)
  const tag = (at: number) => String.fromCharCode(...bytes.subarray(at, at + 4))
  if (bytes.length < 30 || tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || tag(12) !== 'VP8X') return blob
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at + 4, true)
    const next = at + 8 + size + (size % 2)
    if (tag(at) === 'ICCP') {
      view.setUint32(4, view.getUint32(4, true) - (next - at), true)
      bytes[20] &= ~0x20 // cờ "có hồ sơ màu" trong phần đầu VP8X
      return new Blob([bytes.subarray(0, at), bytes.subarray(next)], { type: blob.type })
    }
    at = next
  }
  return blob
}
