import { resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import sharp from 'sharp'
import { usedMemoryMb } from './memory-usage.js'
import { hasFace, judgeFaces, topScore, type DetectedFace, type PhotoIssue } from './photo-issue.js'

export interface PhotoCheck {
  /** Vấn đề của ảnh toàn thân; null khi ảnh ổn hoặc không kiểm tra được. Không bao giờ ném lỗi. */
  check(image: Buffer): Promise<PhotoIssue | null>
}

// Bản build chỉ có .js nên file model đọc theo thư mục gốc dự án.
const MODEL_PATH = resolve(process.cwd(), 'server/photo-check/face_detection_yunet_2023mar.onnx')
const WORKER_URL = new URL(import.meta.url.endsWith('.ts') ? './face-worker.ts' : './face-worker.js', import.meta.url)
const SIDE = 640
/** Lần đầu xem nguyên ảnh, chưa chắc mới xem tiếp. Thu nhỏ trước vì đó là lúc mặt mèo và hình in tụt điểm nhanh nhất. */
const VIEWS = [{ scale: 1, flop: false }, { scale: 0.75, flop: false }, { scale: 0.5, flop: false }, { scale: 1, flop: true }]
const IDLE_MS = 5 * 60_000
/** CPU của gói miễn phí rất yếu: lần đầu phải nạp WASM nên chờ rộng tay. */
const TIMEOUT_MS = 30_000
/** Tính cả ảnh đang kiểm tra. Đầy thì bỏ qua: đây chỉ là cảnh báo, không đáng giữ thêm ảnh trong RAM. */
const MAX_PENDING_CHECKS = 5

type Reply = { id: number; faces?: DetectedFace[]; error?: string }

/**
 * Tìm khuôn mặt trong ảnh toàn thân bằng YuNet chạy ngay trên máy chủ: không gửi ảnh đi đâu, không tốn phí.
 * Thêm khoảng 100 MB RAM (cao điểm 140 MB) khi đang chạy, nên bỏ qua khi máy chủ đã dùng quá `maxMemoryMb`.
 */
export class FacePhotoCheck implements PhotoCheck {
  private worker: Worker | null = null
  private idleTimer: NodeJS.Timeout | undefined
  private nextId = 0
  private pending = 0
  private lastCheck: Promise<unknown> = Promise.resolve()
  private readonly waiting = new Map<number, { done: (faces: DetectedFace[]) => void; fail: (error: Error) => void }>()

  constructor(private readonly maxMemoryMb = 340) {}

  async check(image: Buffer): Promise<PhotoIssue | null> {
    if (this.pending >= MAX_PENDING_CHECKS) {
      console.info('[photo-check] Bỏ qua: đang có quá nhiều ảnh chờ kiểm tra')
      return null
    }
    this.pending += 1
    const task = this.lastCheck.then(() => this.inspect(image)).finally(() => { this.pending -= 1 })
    this.lastCheck = task.catch(() => undefined)
    return task
  }

  private async inspect(image: Buffer): Promise<PhotoIssue | null> {
    const usedMb = await usedMemoryMb()
    if (usedMb > this.maxMemoryMb) {
      console.info(`[photo-check] Bỏ qua: đang dùng ${usedMb} MB RAM, vượt ngưỡng ${this.maxMemoryMb} MB`)
      return null
    }
    const startedAt = performance.now()
    try {
      // Giải nén ảnh một lần, các lần xem sau dùng lại bản thu nhỏ này.
      const base = await sharp(image)
        .flatten({ background: '#ffffff' })
        .resize(SIDE, SIDE, { fit: 'contain', position: 'left top', background: '#000000' })
        .toColourspace('srgb')
        .removeAlpha()
        .raw()
        .toBuffer()
      let faces: DetectedFace[] = []
      let present: boolean | null = null
      const scores: number[] = []
      for (const view of VIEWS) {
        const found = await this.look(base, view.scale, view.flop)
        if (!scores.length) faces = found
        scores.push(topScore(found))
        present = hasFace(scores, VIEWS.length)
        if (present !== null) break
      }
      const issue = judgeFaces(faces, present ?? false)
      console.info(`[photo-check] ${issue ?? 'ổn'}; điểm ${scores.map((score) => score.toFixed(2)).join(' ')}; RAM ${usedMb} MB; ${Math.round(performance.now() - startedAt)} ms`)
      return issue
    } catch (error) {
      console.warn(`[photo-check] Bỏ qua kiểm tra ảnh: ${error instanceof Error ? error.message : 'unknown'}`)
      return null
    }
  }

  private async look(base: Buffer, scale: number, flop: boolean): Promise<DetectedFace[]> {
    if (scale === 1 && !flop) return this.detect(new Uint8Array(base))
    const size = Math.round(SIDE * scale)
    const pixels = await sharp(base, { raw: { width: SIDE, height: SIDE, channels: 3 } })
      .flop(flop)
      .resize(size, size)
      .extend({ right: SIDE - size, bottom: SIDE - size, background: '#000000' })
      .raw()
      .toBuffer()
    return this.detect(new Uint8Array(pixels))
  }

  stop(reason = 'stopped') {
    clearTimeout(this.idleTimer)
    const worker = this.worker
    this.worker = null
    for (const { fail } of this.waiting.values()) fail(new Error(reason))
    this.waiting.clear()
    void worker?.terminate()
  }

  private detect(pixels: Uint8Array): Promise<DetectedFace[]> {
    clearTimeout(this.idleTimer)
    const worker = this.worker ??= this.start()
    const id = this.nextId++
    return new Promise((resolveFaces, reject) => {
      const timer = setTimeout(() => this.stop('timeout'), TIMEOUT_MS)
      const settle = () => {
        clearTimeout(timer)
        this.waiting.delete(id)
        if (this.waiting.size === 0) {
          this.idleTimer = setTimeout(() => this.stop('idle'), IDLE_MS)
          this.idleTimer.unref()
        }
      }
      this.waiting.set(id, {
        done: (faces) => { settle(); resolveFaces(faces) },
        fail: (error) => { settle(); reject(error) },
      })
      worker.postMessage({ id, pixels }, [pixels.buffer as ArrayBuffer])
    })
  }

  private start(): Worker {
    const worker = new Worker(WORKER_URL, { workerData: { modelPath: MODEL_PATH, side: SIDE } })
    worker.unref()
    worker.on('message', (reply: Reply) => {
      const task = this.waiting.get(reply.id)
      if (reply.faces) task?.done(reply.faces)
      else task?.fail(new Error(reply.error ?? 'unknown'))
    })
    worker.on('error', (error) => { if (this.worker === worker) this.stop(error instanceof Error ? error.message : 'worker error') })
    return worker
  }
}
