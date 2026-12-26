import { createHash } from 'node:crypto'
import sharp from 'sharp'
import type { GarmentRecord } from './garment.js'
import type { GarmentRepository } from './garment-repository.js'
import type { ImageStorage } from '../storage/image-storage.js'
import type { AttributeAnalysisInput, GarmentExtractorService } from './garment-extractor.js'
import { fieldsToAnalyze, mergeAnalyzedAttributes, parseStoredAttributes, type AttributeField } from './garment-attributes.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { buildRateLimitKey, MemoryRateLimitStore, type RateLimitStore } from '../http/rate-limit.js'

/** Số món gửi trong một lần gọi model: prompt hướng dẫn chỉ trả tiền một lần cho cả nhóm. */
export const ANALYSIS_BATCH = 8
/**
 * Cạnh dài ảnh gửi đi. Chấm màu/kiểu/chất liệu trên ảnh sản phẩm đã tách nền không cần ảnh lớn;
 * ≤384px thường chỉ tính một ô ảnh (Gemini) thay vì nhiều ô như ảnh 768px.
 */
export const ANALYSIS_IMAGE_SIZE = 384
/** Số lượt tối đa một lần chạy nền (mỗi lượt ANALYSIS_BATCH món). */
const MAX_BACKGROUND_ROUNDS = 25
/** Số ảnh món gửi cho model trả tiền mỗi người mỗi ngày; hết thì món còn lại chờ hôm sau. */
export const DAILY_ANALYSIS_ITEMS = 300
const DAY_MS = 24 * 60 * 60 * 1000

export type AnalyzeResult = {
  updated: GarmentRecord[]
  /** Còn bao nhiêu món chờ; 0 khi xong, khi có món lỗi hoặc hết lượt trong ngày (để không gọi lặp mãi). */
  remaining: number
}

type Prepared = { garment: GarmentRecord; fields: AttributeField[]; hash: string; input: AttributeAnalysisInput; duplicate?: boolean }

/**
 * Chấm thuộc tính AI cho đồ trong tủ chưa có (hoặc còn phiên bản cũ), tiết kiệm chi phí:
 * - gộp nhiều món vào một lần gọi model, ảnh thu nhỏ;
 * - ảnh giống hệt món đã chấm (theo SHA-256) thì dùng lại, không gọi model;
 * - món đã có thuộc tính phiên bản cũ chỉ hỏi các trường mới;
 * - chỉ xét trong N món mới nhất (giới hạn theo gói), mỗi ngày tối đa DAILY_ANALYSIS_ITEMS món;
 * - chạy khi người dùng cần gợi ý, không chạy mỗi lần mở tủ đồ.
 */
export class GarmentAttributeAnalyzer {
  private readonly running = new Map<string, Promise<void>>()

  constructor(
    private readonly repository: GarmentRepository,
    private readonly images: ImageStorage,
    private readonly extractor: () => GarmentExtractorService,
    /** Người dùng đã cho phép phân tích tủ đồ chưa; không truyền thì luôn được phép (test). */
    private readonly isAllowed?: (userId: string) => boolean | Promise<boolean>,
    private readonly rateLimits: RateLimitStore = new MemoryRateLimitStore(),
  ) {}

  private async takeDailyItem(userId: string): Promise<boolean> {
    return (await this.rateLimits.consume(buildRateLimitKey('ai.tag.items', userId), DAY_MS)).count <= DAILY_ANALYSIS_ITEMS
  }

  async analyzePending(userId: string, withinRecent?: number): Promise<AnalyzeResult> {
    // Chưa cho phép thì không gửi ảnh món đồ cho AI.
    if (this.isAllowed && !(await this.isAllowed(userId))) return { updated: [], remaining: 0 }
    const pending = await this.repository.listMissingAttributes(userId, ANALYSIS_BATCH + 1, withinRecent)
    const batch = pending.slice(0, ANALYSIS_BATCH)
    const updated: GarmentRecord[] = []
    const toModel: Prepared[] = []
    let failures = 0
    let limited = false

    for (const garment of batch) {
      const previous = garment.attributes ?? null
      const fields = fieldsToAnalyze(previous)
      // Không còn gì để hỏi (người dùng đã tự chỉnh mọi trường mới): chỉ nâng phiên bản.
      if (!fields.length && previous) {
        const saved = await this.repository.update(userId, garment.id, { attributes: mergeAnalyzedAttributes(previous, previous, []) })
        if (saved) updated.push(saved)
        continue
      }
      let stored: Buffer
      try {
        stored = (await this.images.read(garment.frontProcessedKey || garment.frontOriginalKey)).buffer
      } catch (error) {
        failures++
        console.warn(`[AI Tag] Could not read garment ${garment.id}: ${error instanceof Error ? error.message : 'unknown'}`)
        continue
      }
      const hash = createHash('sha256').update(stored).digest('hex')
      const cached = await this.repository.findAttributesByImageHash?.(hash)
      const reused = cached ? parseStoredAttributes(cached, garment.category) : null
      if (reused) {
        const saved = await this.repository.update(userId, garment.id, {
          attributes: mergeAnalyzedAttributes(previous, { ...reused, source: 'vision', setId: null }, fields, hash),
        })
        if (saved) updated.push(saved)
        continue
      }
      // Cùng ảnh, cùng trường cần hỏi đã có trong lượt này: gửi một lần, dùng chung kết quả.
      const twin = toModel.find((item) => item.hash === hash && item.fields.join() === fields.join())
      if (twin) {
        toModel.push({ ...twin, garment, duplicate: true })
        continue
      }
      try {
        const prepared = await sharp(stored, { limitInputPixels: 24_000_000 })
          .resize({ width: ANALYSIS_IMAGE_SIZE, height: ANALYSIS_IMAGE_SIZE, fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 80, effort: 3 })
          .toBuffer()
        if (!(await this.takeDailyItem(userId))) {
          limited = true
          break
        }
        toModel.push({ garment, fields, hash, input: { buffer: prepared, mimeType: 'image/webp', category: garment.category, fields } })
      } catch (error) {
        failures++
        console.warn(`[AI Tag] Could not prepare garment ${garment.id}: ${error instanceof Error ? error.message : 'unknown'}`)
      }
    }

    if (toModel.length) {
      const unique = toModel.filter((item) => !item.duplicate)
      let results: Awaited<ReturnType<GarmentExtractorService['analyzeGarments']>>
      try {
        results = await this.extractor().analyzeGarments(unique.map((item) => item.input))
      } catch (error) {
        // Hết hạn mức OpenRouter: dừng cả lượt, các món sau cũng sẽ lỗi.
        if (error instanceof ImageProviderError) throw error
        console.warn(`[AI Tag] Batch analysis failed: ${error instanceof Error ? error.message : 'unknown'}`)
        results = unique.map(() => null)
      }
      for (const item of toModel) {
        const fresh = results[unique.findIndex((candidate) => candidate.input === item.input)]
        if (!fresh) {
          failures++
          continue
        }
        const saved = await this.repository.update(userId, item.garment.id, {
          attributes: mergeAnalyzedAttributes(item.garment.attributes ?? null, fresh, item.fields, item.hash),
        })
        if (saved) updated.push(saved)
      }
    }

    const remaining = failures > 0 || limited ? 0 : Math.max(0, pending.length - batch.length)
    return { updated, remaining }
  }

  /**
   * Chạy nền cho tới khi hết món chờ; mỗi người dùng chỉ một lần chạy cùng lúc (tránh chấm trùng,
   * tốn tiền hai lần). Promise trả về xong khi lượt đầu xong, để gợi ý lần này đã có thuộc tính mới.
   */
  schedule(userId: string, withinRecent?: number): Promise<void> {
    const existing = this.running.get(userId)
    if (existing) return existing
    let firstDone!: () => void
    const first = new Promise<void>((resolve) => { firstDone = resolve })
    this.running.set(userId, first)
    void (async () => {
      try {
        for (let round = 0; round < MAX_BACKGROUND_ROUNDS; round++) {
          const { remaining } = await this.analyzePending(userId, withinRecent)
          firstDone()
          if (remaining === 0) break
        }
      } catch (error) {
        console.warn(`[AI Tag] Background analysis stopped: ${error instanceof Error ? error.message : 'unknown'}`)
      } finally {
        firstDone()
        this.running.delete(userId)
      }
    })()
    return first
  }
}
