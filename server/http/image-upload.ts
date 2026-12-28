import type { NextFunction, Request, RequestHandler, Response } from 'express'
import multer from 'multer'
import sharp from 'sharp'
import { MAX_INPUT_PIXELS, optimizeImageForStorage } from '../storage/optimize-image.js'
import { createTokenBucketRateLimit } from './rate-limit.js'
import { UploadBusyError, UploadGate, type UploadLease } from './upload-gate.js'

const MB = 1024 * 1024
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const MAX_IMAGE_SIZE = 10 * MB
/** 4 kênh × 8 bit: đủ cho ảnh điện thoại, không đủ cho PNG 16 bit cỡ lớn. */
const MAX_DECODED_BYTES = MAX_INPUT_PIXELS * 4
/** PNG interlaced và JPEG progressive phải giữ cả ảnh trong RAM khi giải mã. */
const MAX_PROGRESSIVE_DECODED_BYTES = MAX_DECODED_BYTES / 2
/** Giải mã ra lớn hơn mức này thì thu nhỏ trước, để các bước sau (có thể chạy song song) chỉ gặp ảnh nhẹ. */
const MAX_LIGHT_DECODED_BYTES = 2_048 * 2_048 * 4

const MAX_TEXT_FIELDS = 20
const MAX_TEXT_FIELD_SIZE = 64 * 1024
/** Phần chữ và ranh giới multipart, cộng thêm vào dung lượng các ảnh. */
const MAX_FORM_OVERHEAD = MB

const UPLOADS_PER_MINUTE = 12
const UPLOAD_BURST = 120
const MIN_RESERVED_BYTES = MB
/** Bằng thời gian app điện thoại chờ một lần gửi. */
const UPLOAD_DEADLINE_MS = 150_000
const ABANDONED_HOLD_MS = 120_000

const uploadGate = new UploadGate({
  totalBytes: 96 * MB,
  userBytes: 40 * MB,
  maxWaiting: 100,
  maxUserWaiting: 24,
  waitMs: 20_000,
})

const TOO_MANY_UPLOADS = 'Bạn đang tải lên quá nhiều ảnh. Vui lòng thử lại sau ít phút.'

const uploadRateLimit = createTokenBucketRateLimit({
  requestsPerMinute: UPLOADS_PER_MINUTE,
  burst: UPLOAD_BURST,
  key: (request) => `upload:${request.authUser.id}`,
  message: TOO_MANY_UPLOADS,
})

const receivedBytes = (request: Request) => {
  const files: Express.Multer.File[] = request.file
    ? [request.file]
    : Array.isArray(request.files) ? request.files : Object.values(request.files ?? {}).flat()
  return files.reduce((sum, file) => sum + file.size, 0)
}

const onResponseEnd = (response: Response, callback: () => void) => {
  const end = response.end as unknown as (...args: unknown[]) => Response
  response.end = ((...args: unknown[]) => {
    callback()
    return end.apply(response, args)
  }) as unknown as Response['end']
}

const receiveUpload = async (parse: RequestHandler, reservedBytes: number, request: Request, response: Response, next: NextFunction) => {
  const { socket } = request
  if (socket.destroyed) return
  const closed = new AbortController()
  let lease: UploadLease | undefined
  let handling = false
  const release = () => lease?.release()
  const onClose = () => {
    response.off('close', onClose)
    socket.off('close', onClose)
    closed.abort()
    // Client ngắt sau khi gửi xong thì bộ xử lý vẫn đang giữ ảnh trong RAM: chỉ trả chỗ khi nó kết thúc.
    if (handling) setTimeout(release, ABANDONED_HOLD_MS).unref()
    else release()
  }
  response.once('close', onClose)
  socket.once('close', onClose)
  try {
    lease = await uploadGate.acquire(request.authUser.id, reservedBytes, closed.signal)
  } catch (error) {
    if (closed.signal.aborted) return
    if (!(error instanceof UploadBusyError)) { next(error); return }
    response.setHeader('Retry-After', '10')
    if (error.scope === 'user') response.status(429).json({ message: TOO_MANY_UPLOADS, code: 'upload_queue_full' })
    else response.status(503).json({ message: 'Máy chủ đang nhận nhiều ảnh cùng lúc. Vui lòng thử lại sau giây lát.', code: 'upload_queue_full' })
    return
  }
  if (closed.signal.aborted) { release(); return }
  const deadline = setTimeout(() => request.destroy(), UPLOAD_DEADLINE_MS)
  void parse(request, response, (error?: unknown) => {
    clearTimeout(deadline)
    if (closed.signal.aborted || (error && request.destroyed && !request.complete)) return
    if (!error) {
      handling = true
      onResponseEnd(response, () => { handling = false; release() })
      lease?.shrink(Math.max(MIN_RESERVED_BYTES, receivedBytes(request)))
    }
    next(error)
  })
}

const guardUpload = (files: number, parse: RequestHandler): RequestHandler => {
  const maxBytes = files * MAX_IMAGE_SIZE + MAX_FORM_OVERHEAD
  return (request, response, next) => {
    if (!/^multipart\//i.test(request.get('content-type') ?? '')) { next(); return }
    const declared = Number(request.get('content-length') ?? maxBytes)
    if (declared > maxBytes) { next(new multer.MulterError('LIMIT_FILE_SIZE')); return }
    void uploadRateLimit(request, response, () => {
      void receiveUpload(parse, Math.max(MIN_RESERVED_BYTES, declared), request, response, next)
    })
  }
}

export const createImageUpload = (files: number) => {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: MAX_IMAGE_SIZE,
      files,
      fields: MAX_TEXT_FIELDS,
      parts: files + MAX_TEXT_FIELDS,
      fieldSize: MAX_TEXT_FIELD_SIZE,
      fieldNestingDepth: 0,
      fieldArrayIndexLimit: 0,
    },
    fileFilter: (_request, file, callback) => {
      if (ALLOWED_IMAGE_TYPES.has(file.mimetype)) callback(null, true)
      else callback(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname))
    },
  })
  return {
    single: (name: string) => guardUpload(1, upload.single(name)),
    array: (name: string, maxCount?: number) => guardUpload(Math.min(files, maxCount ?? files), upload.array(name, maxCount)),
    fields: (fields: readonly multer.Field[]) => guardUpload(files, upload.fields(fields)),
    any: () => guardUpload(files, upload.any()),
  }
}

const readMetadata = async (buffer: Buffer) => sharp(buffer, { limitInputPixels: false }).metadata()

/** Kiểm tra ảnh thật sự là JPG/PNG/WebP cỡ cho phép. Ảnh giải mã ra quá nặng được thay bằng bản thu nhỏ ngay trong `file`. */
export const validateImageContent = async (
  file: Express.Multer.File,
  options?: { maxDimension?: number },
) => {
  // metadata() chỉ đọc phần đầu tệp; kích thước được kiểm ở dưới.
  const metadata = await readMetadata(file.buffer).catch(() => null)
  const mimeType = metadata?.format === 'jpeg'
    ? 'image/jpeg'
    : metadata?.format === 'png'
      ? 'image/png'
      : metadata?.format === 'webp'
        ? 'image/webp'
        : null
  if (!metadata || !mimeType || mimeType !== file.mimetype || !metadata.width || !metadata.height) {
    throw new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname)
  }
  const pixels = metadata.width * metadata.height
  const decodedBytes = pixels * metadata.channels * (metadata.depth === 'uchar' ? 1 : 2)
  if (pixels > MAX_INPUT_PIXELS || decodedBytes > (metadata.isProgressive ? MAX_PROGRESSIVE_DECODED_BYTES : MAX_DECODED_BYTES)) {
    throw new multer.MulterError('LIMIT_FILE_SIZE', file.fieldname)
  }
  if (options?.maxDimension && Math.max(metadata.width, metadata.height) > options.maxDimension) {
    throw new multer.MulterError('LIMIT_FILE_SIZE', file.fieldname)
  }
  if (decodedBytes > MAX_LIGHT_DECODED_BYTES) {
    const light = await optimizeImageForStorage(file.buffer, mimeType)
    file.buffer = light.buffer
    file.mimetype = light.mimeType
    file.size = light.buffer.length
  }
  return { width: metadata.width, height: metadata.height, mimeType: file.mimetype }
}
