import sharp from 'sharp'

export type PreparedImage = {
  buffer: Buffer
  mimeType: string
}

/** Máy ảnh "24 MP" của điện thoại thật ra chụp 5712 × 4284 = 24,5 MP. */
export const MAX_INPUT_PIXELS = 25_000_000
const MAX_STORED_EDGE = 2_048
const MAX_REUSED_BYTES_PER_PIXEL = 0.4
const PIXEL_CHUNKS = new Set(['VP8 ', 'VP8L', 'VP8X', 'ALPH'])

let decoding = false
const waitingDecodes: Array<() => void> = []

/** Cả máy chủ chỉ giải mã một ảnh người dùng mỗi lúc: một ảnh 24 MP đã chiếm gần 100 MB RAM. Không gọi lồng nhau. */
export async function withImageDecode<T>(decode: () => Promise<T>): Promise<T> {
  if (decoding) await new Promise<void>((resolve) => { waitingDecodes.push(resolve) })
  decoding = true
  try {
    return await decode()
  } finally {
    const next = waitingDecodes.shift()
    if (next) next()
    else decoding = false
  }
}

/** Chỉ gồm điểm ảnh: ảnh có EXIF/XMP (vị trí chụp), ảnh động hay dữ liệu gắn thêm đều phải nén lại để loại bỏ. */
function isPixelOnlyWebp(buffer: Buffer) {
  if (buffer.length < 20 || buffer.toString('latin1', 0, 4) !== 'RIFF' || buffer.toString('latin1', 8, 12) !== 'WEBP') return false
  if (buffer.readUInt32LE(4) + 8 !== buffer.length) return false
  let offset = 12
  while (offset + 8 <= buffer.length) {
    if (!PIXEL_CHUNKS.has(buffer.toString('latin1', offset, offset + 4))) return false
    const size = buffer.readUInt32LE(offset + 4)
    offset += 8 + size + (size % 2)
  }
  return offset === buffer.length
}

/** WebP dùng lại được nguyên trạng: chỉ có điểm ảnh, không vượt cạnh và dung lượng cho phép. */
export async function isReusableWebp(buffer: Buffer, limits: { maxEdge: number; maxBytes: number }) {
  if (buffer.length > limits.maxBytes || !isPixelOnlyWebp(buffer)) return false
  const { width = 0, height = 0 } = await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).metadata()
  return width > 0 && height > 0 && Math.max(width, height) <= limits.maxEdge
}

export async function optimizeImageForStorage(buffer: Buffer, mimeType: string): Promise<PreparedImage> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mimeType)) return { buffer, mimeType }
  return withImageDecode(() => encodeForStorage(buffer, mimeType))
}

async function encodeForStorage(buffer: Buffer, mimeType: string): Promise<PreparedImage> {
  const image = sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS })
  const metadata = await image.metadata()
  const { width = 0, height = 0 } = metadata
  if (
    mimeType === 'image/webp'
    && isPixelOnlyWebp(buffer)
    && Math.max(width, height) <= MAX_STORED_EDGE
    && buffer.length <= width * height * MAX_REUSED_BYTES_PER_PIXEL
  ) {
    // metadata() chỉ đọc phần đầu: giải mã thử để ảnh hỏng vẫn bị từ chối như khi nén lại.
    await sharp(buffer, { limitInputPixels: MAX_INPUT_PIXELS }).resize(16, 16, { fit: 'inside' }).raw().toBuffer()
    return { buffer, mimeType }
  }

  const webp = await image
    .rotate()
    .resize({ width: MAX_STORED_EDGE, height: MAX_STORED_EDGE, fit: 'inside', withoutEnlargement: true })
    // Máy chủ chỉ có 0,15 CPU: nearLossless, smartSubsample hay effort cao hơn làm mỗi ảnh lâu gấp 2–7 lần mà mắt không thấy khác.
    .webp({ quality: metadata.hasAlpha ? 92 : 86, alphaQuality: 100, effort: 2 })
    .toBuffer()

  return { buffer: webp, mimeType: 'image/webp' }
}
