import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { GARMENT_CATEGORIES, type GarmentCategory } from './garment.js'
import { sanitizeGarmentAttributes, type GarmentAttributes } from './garment-attributes.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { AiQueueBusyError, aiImageSemaphore } from '../providers/ai-concurrency.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { catalogLabel, garmentTypeFor, garmentTypes, garmentTagGroups, type CatalogLanguage } from './garment-catalog.js'

export type ExtractedGarment = {
  id: string
  category: GarmentCategory
  name: string
  description: string
  studioImageUrl: string
  isAiGenerated: boolean
  /** Thuộc tính đọc từ ảnh (phong cách, độ trang trọng, vùng cơ thể…), kèm mã bộ nếu tách từ outfit. */
  attributes: GarmentAttributes
}

/** Món nhận diện được nhưng không tạo được ảnh sản phẩm (không lưu, không tính lượt). */
export type FailedExtraction = {
  category: GarmentCategory
  name: string
  /**
   * moderated: bộ lọc nội dung chặn ảnh; failed: lỗi khác (mạng, quá giờ, ảnh hỏng);
   * not_detected: AI không nhận ra món nào trong ảnh (không tạo ảnh, không tính lượt).
   */
  reason: 'moderated' | 'failed' | 'not_detected'
}

export type ExtractionReport = {
  items: ExtractedGarment[]
  failed: FailedExtraction[]
}

/** Lỗi HTTP từ OpenRouter khi tạo ảnh; `retryable` cho lỗi tạm thời, `moderated` khi bị kiểm duyệt chặn. */
export class FluxRequestError extends Error {
  constructor(message: string, readonly status: number, readonly retryable: boolean, readonly moderated: boolean) {
    super(message)
    this.name = 'FluxRequestError'
  }
}

export type GarmentExtractorOptions = {
  openrouterApiKey?: string
  fluxModel?: string
  visionModel?: string
  isMock?: boolean
  fetchImpl?: typeof fetch
}

export type ExtractTargetsOptions = {
  /** Chỉ tách 1 món đúng loại `defaultCategory` (luồng "Thêm món đồ"), không tách cả bộ. */
  single?: boolean
  extractOutfit?: boolean
  extractAccessories?: boolean
  maxItems?: number
  output?: 'studio' | 'crop' | 'original'
  language?: unknown
  autoCategory?: boolean
  itemType?: unknown
}

const DEFAULT_CATEGORY_NAMES: Record<GarmentCategory, string> = {
  tops: 'Áo trong',
  outerwear: 'Áo khoác',
  bottoms: 'Quần',
  onepiece: 'Đồ một mảnh',
  shoes: 'Giày',
  accessories: 'Phụ kiện',
}

const DEFAULT_CATEGORY_DESCRIPTIONS: Record<GarmentCategory, string> = {
  tops: 'top clothing item: shirt, t-shirt, sweater, or blouse',
  outerwear: 'outerwear garment: jacket, blazer, coat, or cardigan',
  bottoms: 'bottom garment: pants, jeans, trousers, shorts, or skirt',
  onepiece: 'one-piece garment covering torso and legs: dress, gown, jumpsuit, kimono, or robe',
  shoes: 'footwear shown as one matching left-and-right pair: shoes, sneakers, boots, or sandals',
  accessories: 'fashion accessories: necklace, watch, bag, hat, or glasses',
}

/** Món luôn đi theo đôi (giày dép, tất, hoa tai, găng tay): ảnh sản phẩm phải có đủ một đôi. */
const PAIRED_ITEM_PATTERN = /giày|giầy|dép|guốc|sandal|sneaker|boot|bốt|shoe|loafer|slipper|heel|tất|vớ|sock|hoa tai|khuyên tai|bông tai|earring|găng|glove/i
export const isPairedItem = (item: { category: GarmentCategory; name: string; description?: string }) =>
  item.category === 'shoes' || PAIRED_ITEM_PATTERN.test(`${item.name} ${item.description ?? ''}`)

const OPENROUTER_IMAGE_API_URL = 'https://openrouter.ai/api/v1/images'
const OPENROUTER_CHAT_API_URL = 'https://openrouter.ai/api/v1/chat/completions'
export const MAX_DETECTED_TARGETS = 5
const MAX_GENERATED_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_GENERATED_BASE64_CHARS = Math.ceil(MAX_GENERATED_IMAGE_BYTES / 3) * 4
const catalogInstructions = Object.entries(garmentTypes).map(([category, types]) =>
  `${category}: ${types.map(type => type.id).join(', ')}`).join('; ')
const tagInstructions = Object.values(garmentTagGroups).flat().map(tag => tag.id).join(', ')
const modelLanguages: Record<CatalogLanguage, string> = { vi: 'Vietnamese', en: 'English', 'zh-Hant': 'Traditional Chinese (Taiwan)' }
const parseLanguage = (language: unknown): CatalogLanguage => language === 'en' || language === 'zh-Hant' ? language : 'vi'

export type GarmentTarget = {
  category: GarmentCategory
  name: string
  description: string
  box_2d?: [number, number, number, number] // [ymin, xmin, ymax, xmax] on 0-1000 scale
  /** Món mặc định khi bước nhận diện không ra kết quả (không phải món AI thật sự thấy). */
  isFallback?: boolean
  /** Thuộc tính thô model vision trả về; được làm sạch khi tạo kết quả. */
  rawAttributes?: unknown
}

/** Phần prompt chung mô tả các trường thuộc tính (dùng cho cả tách đồ lẫn phân tích lại đồ cũ). */
const ATTRIBUTE_INSTRUCTIONS = `For each item also return "attributes":
- "styles": 1-3 of "casual","street","sport","office","formal","party","traditional","cosplay","loungewear" (e.g. a football jersey is "sport"; kimono, hakama, hanfu, áo dài are "traditional"; a suit jacket is "office"/"formal").
- "formality": 1 (gym/sleepwear) to 5 (black-tie / ceremonial).
- "warmth": 1 (tank top, shorts, sandals) to 5 (down jacket, heavy winter boots).
- "colors": up to 3 simple English color names, dominant first (e.g. "black","red","navy","beige","white").
- "pattern": one of "solid","striped","checked","floral","graphic","print","other".
- "seasons": any of "spring","summer","autumn","winter" the item suits.
- "coverage": body zones the item occupies, from "head","neck","torso","arms","waist","legs","feet","hands","carry" (carry = bags held/worn). A dress or kimono is ["torso","arms","legs"]; a belt or obi is ["waist"]; a hat is ["head"].
- "layer": for items covering the torso only: "base" (worn against the body: shirt, t-shirt, dress), "mid" (sweater, vest, cardigan worn over a base), "outer" (jacket, coat, haori). Use null for bottoms, shoes and accessories.
- "itemType": the most accurate ID for its category, or null. ${catalogInstructions}.
- "tags": up to 6 IDs of clearly visible or unambiguous attributes, from ${tagInstructions}.`


/**
 * Model vision hay trả nhãn ngoài 5 loại của app (dress, kimono, robe, bag, hat…). Trước đây
 * các món này bị loại hết, nên ảnh váy liền/áo dài/kimono ra 0 món. Quy về loại gần nhất.
 */
const CATEGORY_ALIASES: Array<[RegExp, GarmentCategory]> = [
  [/^(top|tops|shirt|t-?shirt|blouse|sweater|hoodie|polo|tank)s?$/, 'tops'],
  [/^(onepiece|one-?piece|dress|gown|jumpsuit|romper|kimono|robe|hanfu|ao ?dai|áo dài|qipao|cheongsam|yukata|hanbok|sari|overall)s?$/, 'onepiece'],
  [/^(outerwear|jacket|coat|blazer|cardigan|vest|cape|cloak|haori|parka|trench)s?$/, 'outerwear'],
  [/^(bottom|bottoms|pants|trousers|jeans|shorts|skirt|leggings|hakama)s?$/, 'bottoms'],
  [/^(shoe|shoes|footwear|sneakers?|boots?|sandals?|heels?|loafers?|slippers?|geta|zori)$/, 'shoes'],
  [/^(accessory|accessories|bag|handbag|backpack|hat|cap|belt|obi|scarf|jewelry|jewellery|necklace|earrings?|bracelet|watch|glasses|sunglasses|hair ?accessory|tie|gloves?)s?$/, 'accessories'],
]

export const normalizeGarmentCategory = (raw: string | undefined): GarmentCategory | null => {
  const value = raw?.trim().toLowerCase().replace(/[_]+/g, ' ')
  if (!value) return null
  if (GARMENT_CATEGORIES.includes(value as GarmentCategory)) return value as GarmentCategory
  const typeId = value.replace(/\s+/g, '-')
  const ofType = GARMENT_CATEGORIES.find(category => garmentTypeFor(category, typeId))
  if (ofType) return ofType
  for (const [pattern, category] of CATEGORY_ALIASES) if (pattern.test(value)) return category
  return null
}

export async function cropGarmentBox(
  imageBuffer: Buffer,
  box: [number, number, number, number],
  forEditingModel = true,
): Promise<Buffer> {
  const image = sharp(imageBuffer)
  const meta = await image.metadata()
  const width = meta.width ?? 1000
  const height = meta.height ?? 1000

  const rawTop = Math.floor((box[0] / 1000) * height)
  const rawLeft = Math.floor((box[1] / 1000) * width)
  const rawBottom = Math.ceil((box[2] / 1000) * height)
  const rawRight = Math.ceil((box[3] / 1000) * width)

  const rawW = rawRight - rawLeft
  const rawH = rawBottom - rawTop

  // Thêm 15% padding để không bị chém lẹm vào viền món đồ
  const padding = forEditingModel ? 0.15 : 0.04
  const padX = Math.round(rawW * padding)
  const padY = Math.round(rawH * padding)

  let left = Math.max(0, rawLeft - padX)
  let top = Math.max(0, rawTop - padY)
  let right = Math.min(width, rawRight + padX)
  let bottom = Math.min(height, rawBottom + padY)

  let cropW = right - left
  let cropH = bottom - top

  // Đảm bảo kích thước tối thiểu 256px để FLUX không từ chối vì ảnh quá nhỏ
  const MIN_DIM = forEditingModel ? 256 : 1
  if (cropW < MIN_DIM && width >= MIN_DIM) {
    const diff = MIN_DIM - cropW
    left = Math.max(0, left - Math.floor(diff / 2))
    right = Math.min(width, left + MIN_DIM)
    if (right - left < MIN_DIM) left = Math.max(0, right - MIN_DIM)
    cropW = right - left
  }
  if (cropH < MIN_DIM && height >= MIN_DIM) {
    const diff = MIN_DIM - cropH
    top = Math.max(0, top - Math.floor(diff / 2))
    bottom = Math.min(height, top + MIN_DIM)
    if (bottom - top < MIN_DIM) top = Math.max(0, bottom - MIN_DIM)
    cropH = bottom - top
  }

  return image
    .extract({ left, top, width: cropW, height: cropH })
    .png()
    .toBuffer()
}

function parseBox2d(val: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(val) || val.length !== 4) return undefined
  if (!val.every(value => typeof value === 'number' && Number.isFinite(value))) return undefined
  const scale = val.every(value => value >= 0 && value <= 1) ? 1000 : 1
  const clamp = (value: number) => Math.min(1000, Math.max(0, Math.round(value * scale)))
  const [y1, x1, y2, x2] = [clamp(val[0]), clamp(val[1]), clamp(val[2]), clamp(val[3])]
  return y2 > y1 && x2 > x1 ? [y1, x1, y2, x2] : undefined
}

function isRepeatedDetection(first: GarmentTarget, second: GarmentTarget) {
  if (first.category !== second.category) return false
  if (!first.box_2d || !second.box_2d) {
    return first.category === 'accessories'
      ? first.name.toLowerCase().trim() === second.name.toLowerCase().trim()
      : true
  }
  const [top, left, bottom, right] = first.box_2d
  const [otherTop, otherLeft, otherBottom, otherRight] = second.box_2d
  const intersection = Math.max(0, Math.min(bottom, otherBottom) - Math.max(top, otherTop))
    * Math.max(0, Math.min(right, otherRight) - Math.max(left, otherLeft))
  const union = (bottom - top) * (right - left) + (otherBottom - otherTop) * (otherRight - otherLeft) - intersection
  return intersection / union >= 0.8
}

/**
 * OpenRouter cũng trả 403 khi key hết hạn mức chi tiêu hoặc tài khoản hết credit ("Key limit
 * exceeded"). Đó là lỗi cấu hình của máy chủ, không phải ảnh bị kiểm duyệt: dừng cả lượt tách
 * (máy chủ hoàn lượt) và báo rõ, thay vì đánh dấu từng món là bị chặn.
 */
const QUOTA_ERROR_PATTERN = /key limit|limit exceeded|insufficient (credits|balance)|out of credits|credit limit|requires more credits/i

const quotaError = (source: string, status: number, detail: string) => {
  console.error(`[AI Extract] ${source} quota exhausted (HTTP ${status}): ${detail}. Raise the OpenRouter key limit or add credits.`)
  return new ImageProviderError(
    'provider_unavailable',
    503,
    'Dịch vụ AI tạm thời hết hạn mức. Lượt của bạn đã được hoàn lại, vui lòng thử lại sau.',
    { cause: new Error(detail) },
  )
}

/** Lý do lỗi do nhà cung cấp trả về (rút gọn) để ghi log, không chứa dữ liệu ảnh. */
const readErrorDetail = async (response: Response): Promise<string> => {
  const text = await response.text().catch(() => '')
  if (!text) return ''
  try {
    const parsed = JSON.parse(text) as { error?: { message?: string; metadata?: { reasons?: unknown } }; message?: string }
    const reasons = parsed.error?.metadata?.reasons
    const message = parsed.error?.message ?? parsed.message ?? ''
    return `${message}${reasons ? ` ${JSON.stringify(reasons)}` : ''}`.slice(0, 300)
  } catch {
    return text.slice(0, 300)
  }
}

export class GarmentExtractorService {
  /** Thời gian chờ trước khi thử lại; test thay bằng 0 để chạy nhanh. */
  retryDelay = () => new Promise<void>((resolve) => setTimeout(resolve, 2_500))
  private readonly fetchImpl: typeof fetch

  constructor(
    private readonly images: ImageStorage,
    private readonly options: GarmentExtractorOptions = {},
  ) {
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  async extractAndGenerate(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory = 'tops',
    extractOptions?: ExtractTargetsOptions,
  ): Promise<ExtractedGarment[]> {
    return (await this.extractWithReport(imageBuffer, mimeType, defaultCategory, extractOptions)).items
  }

  /**
   * Như extractAndGenerate, kèm danh sách món nhận ra được nhưng FLUX không tạo được ảnh.
   * Món lỗi bị bỏ hẳn (không lưu ảnh cắt thô) để máy chủ hoàn lượt và app báo cho người dùng.
   */
  async extractWithReport(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory = 'tops',
    extractOptions?: ExtractTargetsOptions,
  ): Promise<ExtractionReport> {
    const output = extractOptions?.output ?? 'studio'
    if (output === 'original' && extractOptions?.single) {
      const type = garmentTypeFor(defaultCategory, extractOptions.itemType)
      const language = parseLanguage(extractOptions.language)
      const fallback = this.createFallbackTarget(defaultCategory)
      return { items: [await this.savePhotoTarget(imageBuffer, mimeType, {
        ...fallback,
        name: type ? catalogLabel(type, language) : { vi: fallback.name, en: 'New item', 'zh-Hant': '新單品' }[language],
        rawAttributes: { itemType: type?.id },
      }, 'user')], failed: [] }
    }
    // 1. Chế độ mock: trả về dữ liệu mẫu không tốn quota
    if (this.options.isMock) {
      return { items: await this.generateMockExtraction(imageBuffer, mimeType, defaultCategory), failed: [] }
    }

    // 2. Tự động nhận diện chính xác các món đồ có trong ảnh (Quần, Áo, Vòng cổ, Đồng hồ...)
    // Nếu có chỉ định tùy chọn thủ công (legacy/tests), sử dụng getTargetGarments
    let targets: GarmentTarget[]
    if (extractOptions?.single) {
      // Thêm đúng 1 món theo loại người dùng chọn: ảnh có lộ món khác (quần, giày…) cũng bỏ qua.
      // Vẫn nhận diện cả ảnh để lấy tên, mô tả và khung đúng của món thuộc loại đó.
      const detected = await this.detectGarmentsWithVision(imageBuffer, mimeType, defaultCategory, extractOptions.language, output === 'crop', !extractOptions.autoCategory)
      const match = extractOptions.autoCategory
        ? detected[0]
        : detected.find((target) => target.category === defaultCategory)
      targets = match ? [match] : [this.createFallbackTarget(defaultCategory)]
      if (output === 'crop' && (!match || match.isFallback || (!match.box_2d && detected.length > 1))) {
        return { items: [], failed: [{ category: defaultCategory, name: 'Món đồ trong ảnh', reason: 'not_detected' }] }
      }
      const primary = targets[0]
      const chosenType = primary && garmentTypeFor(primary.category, extractOptions.itemType)
      if (primary && chosenType) primary.rawAttributes = { ...Object(primary.rawAttributes), itemType: chosenType.id }
    } else if (extractOptions && (extractOptions.extractOutfit !== undefined || extractOptions.extractAccessories !== undefined)) {
      targets = this.getTargetGarments(defaultCategory, extractOptions)
    } else {
      targets = await this.detectGarmentsWithVision(imageBuffer, mimeType, defaultCategory, extractOptions?.language, output === 'crop')
      // Tách cả bộ mà AI không nhận ra món nào: đừng bịa một "Áo trong" từ cả ảnh (FLUX gần như
      // chắc chắn hỏng hoặc bị chặn vì ảnh có người). Báo lại để người dùng thử ảnh khác.
      if (targets.every((target) => target.isFallback)) {
        return { items: [], failed: [{ category: defaultCategory, name: 'Món đồ trong ảnh', reason: 'not_detected' }] }
      }
    }

    const requestedLimit = extractOptions?.maxItems
    const targetLimit = Number.isInteger(requestedLimit) && Number(requestedLimit) >= 0
      ? Math.min(MAX_DETECTED_TARGETS, Number(requestedLimit))
      : MAX_DETECTED_TARGETS
    const multipleDetected = targets.length > 1
    targets = targets.slice(0, targetLimit)

    // 3. Gọi model FLUX tuần tự từng món và qua semaphore dùng chung để bảo vệ RAM instance.
    const results: ExtractedGarment[] = []
    const failed: FailedExtraction[] = []

    for (const item of targets) {
      try {
        if (output === 'crop') {
          if (!item.box_2d && multipleDetected) {
            failed.push({ category: item.category, name: item.name, reason: 'failed' })
            continue
          }
          const cropped = item.box_2d ? await cropGarmentBox(imageBuffer, item.box_2d, false) : imageBuffer
          results.push(await this.savePhotoTarget(cropped, item.box_2d ? 'image/png' : mimeType, item, 'vision'))
          continue
        }
        let generated: ExtractedGarment
        try {
          generated = await aiImageSemaphore.run(() => this.generateWithFlux(item, imageBuffer, mimeType))
        } catch (err) {
          // Ảnh cắt (thường lẫn cả người) bị kiểm duyệt chặn: vẽ lại flat-lay chỉ từ mô tả của
          // model vision (màu, chất liệu, dáng). Giống món gốc kém hơn nhưng vẫn đúng món.
          if (!(err instanceof FluxRequestError && err.moderated)) throw err
          console.warn(`[AI Extract] Reference for "${item.name}" was moderated; regenerating from description only.`)
          generated = await aiImageSemaphore.run(() => this.generateWithFlux(item, imageBuffer, mimeType, true))
        }
        results.push(generated)
      } catch (err) {
        // No provider work started when the shared queue is saturated. Surface
        // a retryable error so the reserved credits are refunded.
        if (err instanceof AiQueueBusyError) throw err
        // Hết hạn mức: các món sau cũng sẽ lỗi y hệt, dừng luôn để hoàn toàn bộ lượt.
        if (err instanceof ImageProviderError) throw err
        const reason = err instanceof Error ? err.message : String(err)
        // Phân biệt rõ lỗi có tốn phí (HTTP 200 nhưng payload hỏng) vs không tốn phí (HTTP 4xx/5xx/timeout)
        const chargedLikely = reason.includes('invalid image payload') || reason.includes('empty image payload')
        console.warn(
          `[AI Extract] FLUX item generation failed for "${item.name}"; skipped.` +
          ` Reason: ${reason}` +
          (chargedLikely ? ' [WARNING: API may have charged for this request]' : ' [No charge expected]'),
        )
        // Không lưu ảnh cắt thô làm "món đồ": người dùng tưởng AI vẽ ra như vậy và mất lượt oan.
        failed.push({
          category: item.category,
          name: item.name,
          reason: err instanceof FluxRequestError && err.moderated ? 'moderated' : 'failed',
        })
      }
    }

    // Nhiều món từ cùng một ảnh outfit: gắn chung một mã bộ để bộ máy gợi ý ưu tiên mặc lại nguyên bộ.
    if (results.length > 1) {
      const setId = randomUUID()
      for (const result of results) result.attributes = { ...result.attributes, setId }
    }
    return { items: results, failed }
  }

  /**
   * Phân tích lại thuộc tính của một món đã có trong tủ (ảnh sản phẩm đã tách nền), cho đồ thêm
   * trước khi có tính năng thuộc tính. Trả null khi không gọi được model vision; không tạo ảnh.
   */
  async analyzeGarment(
    imageBuffer: Buffer,
    mimeType: string,
    category: GarmentCategory,
    name: string,
  ): Promise<GarmentAttributes | null> {
    if (this.options.isMock) return sanitizeGarmentAttributes(null, category, 'inferred')
    const apiKey = this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = this.options.visionModel || process.env.OPENROUTER_VISION_MODEL
    if (!apiKey || !model) return null

    const systemPrompt = `You are a fashion catalog tagger. The image shows ONE product from a user's wardrobe.
Its category is "${category}" and its name is "${name.slice(0, 80)}".
${ATTRIBUTE_INSTRUCTIONS}
Return strictly a JSON object: { "attributes": { "styles": [], "formality": 1, "warmth": 1, "colors": [], "pattern": "solid", "seasons": [], "coverage": [], "layer": null } }`

    const res = await this.fetchImpl(OPENROUTER_CHAT_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': 'https://fitting-room.local',
        'X-Title': 'Fitting Room Garment Tagger',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Tag this product.' },
              { type: 'image_url', image_url: { url: `data:${mimeType};base64,${imageBuffer.toString('base64')}` } },
            ],
          },
        ],
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(30_000),
    })
    if (!res.ok) {
      const detail = await readErrorDetail(res)
      if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('Vision', res.status, detail)
      console.warn(`[Vision AI] Tagging HTTP ${res.status}: ${detail}`)
      return null
    }
    const json = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
    const content = json.choices?.[0]?.message?.content?.trim()
    if (!content) return null
    try {
      const parsed = JSON.parse(content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as { attributes?: unknown }
      return sanitizeGarmentAttributes(parsed.attributes ?? parsed, category, 'vision')
    } catch {
      console.warn('[Vision AI] Tagging returned invalid JSON')
      return null
    }
  }

  private async detectGarmentsWithVision(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory,
    language?: unknown,
    strict = false,
    prioritizeCategory = true,
  ): Promise<GarmentTarget[]> {
    const apiKey = this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = this.options.visionModel || process.env.OPENROUTER_VISION_MODEL

    if (!apiKey || !model) {
      if (strict) throw new ImageProviderError('provider_unavailable', 503, 'Dịch vụ nhận diện ảnh chưa sẵn sàng.')
      return [this.createFallbackTarget(defaultCategory)]
    }
    const nameLanguage = modelLanguages[parseLanguage(language)]

    const systemPrompt = `You are an expert AI fashion catalog inspector and item locator.
Analyze this fashion image and detect the primary, clearly visible clothing items and prominent accessories.

Allowed categories (use ONLY these 6 values):
- "tops": upper garments (shirt, t-shirt, polo, hoodie, sweater, blouse).
- "onepiece": ONE garment that covers both torso and legs: dresses, gowns, jumpsuits, kimono, yukata, hanfu, áo dài, qipao, hanbok, robes. If a separate bottom (e.g. hakama, skirt) is worn under/over it, still detect that bottom separately as "bottoms".
- "outerwear": jackets, coats, blazers, cardigans.
- "bottoms": lower garments (pants, jeans, trousers, shorts, skirt, hakama).
- "shoes": footwear (sneakers, shoes, boots, sandals, loafers).
- "accessories": fashion accessories (bags, handbags, backpacks, watches/wristwatches, sunglasses, hats, scarves, necklaces, belts, obi sashes, hair ornaments).

CRITICAL RULES:
1. ONLY 1 ITEM RULE: If the photo shows ONLY a single standalone garment (e.g. flat lay of just one shirt or pants), return ONLY that 1 item.
2. OUTFIT PHOTOS: Detect the primary standalone outfit pieces and visible accessories (maximum 4 to 5 items total):
   - The main top or outerwear. If an inner shirt is mostly hidden beneath a closed/buttoned jacket, ONLY detect the outerwear jacket! DO NOT detect a tiny sliver of an undershirt.
   - The bottom garment (skirt or pants).
   - The footwear (shoes) if clearly shown.
   - Visible fashion accessories (e.g. handbag/bag, wristwatch/watch, sunglasses, hat, necklace) if clearly worn or held.
   - DO NOT detect socks, underwear, phone cases, or tiny buttons.
3. FLAT-LAY COLLECTIONS: Detect each distinct garment or accessory, even if two items share the same category. For a matching pair of shoes or earrings return one item. Return at most 5 items.
4. PRECISE BOUNDING BOXES (box_2d): For each item, provide its exact 2D bounding box as [ymin, xmin, ymax, xmax] normalized on a 0-1000 scale.
5. Write a concise item name in ${nameLanguage}.
6. Provide precise English for "description" detailing color, pattern, material, and cut for studio product photography.

${ATTRIBUTE_INSTRUCTIONS}

Return strictly a JSON object:
{
  "items": [
    {
      "category": "tops" | "onepiece" | "bottoms" | "outerwear" | "shoes" | "accessories",
      "name": "concise Vietnamese name",
      "description": "precise English description",
      "box_2d": [ymin, xmin, ymax, xmax],
      "attributes": { "styles": [], "formality": 1, "warmth": 1, "colors": [], "pattern": "solid", "seasons": [], "coverage": [], "layer": null }
    }
  ]
}`

    const userPrompt = `Identify and locate every individual clothing item and fashion accessory in this photo with its box_2d. The user is adding this under category: "${defaultCategory}". If only 1 item is shown, output only that 1 item.`

    try {
      const res = await this.fetchImpl(OPENROUTER_CHAT_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': 'https://fitting-room.local',
          'X-Title': 'Fitting Room Garment Extractor',
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content: systemPrompt,
            },
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: userPrompt,
                },
                {
                  type: 'image_url',
                  image_url: {
                    url: `data:${mimeType};base64,${imageBuffer.toString('base64')}`,
                  },
                },
              ],
            },
          ],
          response_format: { type: 'json_object' },
        }),
        signal: AbortSignal.timeout(30_000),
      })

      if (!res.ok) {
        const detail = await readErrorDetail(res)
        if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('Vision', res.status, detail)
        console.warn(`[Vision AI] HTTP ${res.status} from ${model}: ${detail}.`)
        if (strict) throw new ImageProviderError('provider_unavailable', 502, 'Dịch vụ nhận diện ảnh đang gián đoạn.')
        return [this.createFallbackTarget(defaultCategory)]
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
      }
      const rawContent = json.choices?.[0]?.message?.content
      if (typeof rawContent !== 'string' || !rawContent.trim()) {
        if (strict) throw new ImageProviderError('provider_unavailable', 502, 'Dịch vụ nhận diện ảnh trả kết quả không hợp lệ.')
        console.warn(`[Vision AI] ${model} returned no content (finish_reason=${json.choices?.[0]?.finish_reason ?? 'unknown'}). Falling back to single target.`)
        return [this.createFallbackTarget(defaultCategory)]
      }

      let cleanJson = rawContent.trim()
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
      }

      const parsed = JSON.parse(cleanJson) as
        | { items?: Array<{ category?: string; name?: string; description?: string; box_2d?: unknown; box?: unknown; attributes?: unknown }> }
        | Array<{ category?: string; name?: string; description?: string; box_2d?: unknown; box?: unknown; attributes?: unknown }>
      const rawList = Array.isArray(parsed) ? parsed : parsed?.items
      if (!Array.isArray(rawList)) throw new Error('Missing item list')

      const validTargets: GarmentTarget[] = []
      for (const raw of rawList.slice(0, MAX_DETECTED_TARGETS * 2)) {
        if (!raw || typeof raw !== 'object') continue
        const cat = normalizeGarmentCategory(typeof raw.category === 'string' ? raw.category : undefined)
        if (!cat) {
          console.warn(`[Vision AI] Skipped item with unknown category "${raw.category ?? ''}"`)
          continue
        }

        const name = (typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : DEFAULT_CATEGORY_NAMES[cat]).slice(0, 80)
        const description = (typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : DEFAULT_CATEGORY_DESCRIPTIONS[cat]).slice(0, 600)
        const box_2d = parseBox2d(raw.box_2d ?? raw.box)

        const target = {
          category: cat,
          name,
          description,
          box_2d,
          rawAttributes: raw.attributes,
        }
        if (!validTargets.some(previous => isRepeatedDetection(previous, target))) validTargets.push(target)
        if (validTargets.length === MAX_DETECTED_TARGETS) break
      }

      if (validTargets.length === 0) {
        console.warn(`[Vision AI] No usable items in response (${rawList.length} raw). Falling back to single target.`)
        return [this.createFallbackTarget(defaultCategory)]
      }

      // Reorder so that the target matching defaultCategory is placed at index 0 (primary item)
      const primaryIdx = validTargets.findIndex((t) => t.category === defaultCategory)
      if (prioritizeCategory && primaryIdx > 0) {
        const [primary] = validTargets.splice(primaryIdx, 1)
        validTargets.unshift(primary!)
      }

      return validTargets
    } catch (error) {
      if (error instanceof ImageProviderError) throw error
      if (strict) {
        if (error instanceof Error && error.name === 'TimeoutError') {
          throw new ImageProviderError('timeout', 504, 'Dịch vụ nhận diện ảnh đã quá thời gian.', { cause: error })
        }
        throw new ImageProviderError('provider_unavailable', 502, 'Dịch vụ nhận diện ảnh đang gián đoạn.', { cause: error })
      }
      console.warn(`[AI Extract] Vision detection failed (${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown'}); using default category`)
      return [this.createFallbackTarget(defaultCategory)]
    }
  }

  private async savePhotoTarget(buffer: Buffer, mimeType: string, item: GarmentTarget, source: 'vision' | 'user'): Promise<ExtractedGarment> {
    const key = await this.images.save(buffer, mimeType)
    return {
      id: randomUUID(),
      category: item.category,
      name: item.name,
      description: item.description,
      studioImageUrl: this.images.publicUrl(key),
      isAiGenerated: false,
      attributes: sanitizeGarmentAttributes(item.rawAttributes, item.category, source),
    }
  }

  private createFallbackTarget(category: GarmentCategory): GarmentTarget {
    return {
      category,
      isFallback: true,
      name: DEFAULT_CATEGORY_NAMES[category] || 'Món đồ chính',
      description: DEFAULT_CATEGORY_DESCRIPTIONS[category] || 'clothing item',
    }
  }

  private getTargetGarments(
    defaultCategory: GarmentCategory,
    options: ExtractTargetsOptions = {},
  ): GarmentTarget[] {
    const primaryTarget: GarmentTarget = {
      category: defaultCategory,
      name: DEFAULT_CATEGORY_NAMES[defaultCategory] || 'Món đồ chính',
      description: DEFAULT_CATEGORY_DESCRIPTIONS[defaultCategory] || 'clothing item',
    }

    const targets: GarmentTarget[] = [primaryTarget]

    // 1. Nếu chọn tách cả set đồ phối: Chỉ tách thêm đúng 1 món đồ phối tương ứng (Quần hoặc Áo)
    if (options.extractOutfit) {
      if (defaultCategory === 'tops') {
        targets.push({
          category: 'bottoms',
          name: 'Quần / Váy',
          description: 'bottom garment: pants, trousers, jeans, or skirt from the outfit',
        })
      } else if (defaultCategory === 'bottoms') {
        targets.push({
          category: 'tops',
          name: 'Áo trong',
          description: 'top garment: shirt, t-shirt, or blouse from the outfit',
        })
      } else if (defaultCategory === 'outerwear') {
        targets.push({
          category: 'tops',
          name: 'Áo trong',
          description: 'inner top garment: shirt or t-shirt from the outfit',
        })
      }
    }

    // 2. Nếu chọn tách phụ kiện: Bóc tách riêng trang sức/phụ kiện (Vòng cổ, Đồng hồ, Túi xách...)
    // Sử dụng prompt chuyên biệt về trang sức để FLUX không bao giờ sinh lại áo
    if (options.extractAccessories && defaultCategory !== 'accessories') {
      targets.push({
        category: 'accessories',
        name: 'Phụ kiện (Vòng cổ / Đồng hồ)',
        description: 'the jewelry accessories: necklace, chain, wristwatch, watch, or wearable accessories worn in the reference image',
      })
    }

    return targets
  }

  private async generateWithFlux(
    item: GarmentTarget,
    imageBuffer: Buffer,
    mimeType: string,
    /** Vẽ chỉ từ mô tả, không gửi ảnh tham chiếu (dùng khi ảnh cắt bị bộ lọc nội dung chặn). */
    textOnly = false,
  ): Promise<ExtractedGarment> {
    const apiKey = this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = this.options.fluxModel || process.env.OPENROUTER_IMAGE_MODEL

    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured in .env.')
    }

    if (!model) {
      throw new Error('OPENROUTER_IMAGE_MODEL is not configured in .env. Vui lòng cấu hình OPENROUTER_IMAGE_MODEL trong file .env.')
    }

    let referenceBuffer = imageBuffer
    let referenceMimeType = mimeType

    // Nếu đối tượng có bounding box phát hiện bởi Vision AI, crop riêng phần đó để FLUX không bị lẫn các món khác
    if (item.box_2d) {
      try {
        referenceBuffer = await cropGarmentBox(imageBuffer, item.box_2d)
        referenceMimeType = 'image/png'
      } catch {
        console.warn('[AI Extract] Crop failed; using validated source image')
      }
    }

    const basePrompt = isPairedItem(item)
      ? `Professional high-end commercial e-commerce studio product photograph of ONE MATCHING PAIR of this item: ${item.name} (${item.description}) isolated from the reference image. Show exactly two pieces that form one pair — the left one and the right one, mirrored versions of the same design, color and material — placed side by side and slightly angled, on a pure solid white background, centered, ultra-sharp detail, soft commercial studio lighting, 8k resolution, no person, no feet, no legs, no body parts, no model, no other objects, never a single piece and never more than one pair.`
      : `Professional high-end commercial e-commerce studio product photograph of ONLY this single item: ${item.name} (${item.description}) isolated from the reference image. Clean product display laid completely flat on pure solid white background, front view, centered, ultra-sharp detail, soft commercial studio lighting, 8k resolution, no person, no body parts, no human face, no model, no other objects or accessories, strictly ONLY this one single ${item.name}.`

    // Không có ảnh tham chiếu thì bỏ cụm "isolated from the reference image" để model không đi tìm ảnh.
    const fluxPrompt = textOnly ? basePrompt.replace(' isolated from the reference image', '') : basePrompt
    const payload = {
      model,
      prompt: fluxPrompt,
      ...(textOnly ? {} : {
        input_references: [
          {
            type: 'image_url',
            image_url: {
              url: `data:${referenceMimeType};base64,${referenceBuffer.toString('base64')}`,
            },
          },
        ],
      }),
      resolution: '768',
      aspect_ratio: '1:1',
      n: 1,
    }

    // Lỗi tạm thời (429, 5xx, quá giờ, rớt mạng) thử lại một lần; lỗi 4xx khác (vd. 403 bị
    // kiểm duyệt chặn) thử lại cũng vô ích nên dừng ngay.
    let res: Response | null = null
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        res = await this.fetchImpl(OPENROUTER_IMAGE_API_URL, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(120_000),
        })
      } catch (error) {
        if (attempt < 2) {
          console.warn(`[AI Extract] FLUX request failed (${error instanceof Error ? error.name : 'error'}); retrying once`)
          await this.retryDelay()
          continue
        }
        throw error
      }
      if (res.ok) break
      const retryable = res.status === 429 || res.status === 408 || res.status >= 500
      const detail = await readErrorDetail(res)
      if (retryable && attempt < 2) {
        console.warn(`[AI Extract] OpenRouter FLUX HTTP ${res.status}; retrying once. ${detail}`)
        await this.retryDelay()
        continue
      }
      if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('FLUX', res.status, detail)
      // OpenRouter trả 403 khi bộ lọc kiểm duyệt gắn cờ ảnh/prompt đầu vào.
      const moderated = res.status === 403 || /moderat|flagged|safety|content policy/i.test(detail)
      throw new FluxRequestError(`OpenRouter FLUX returned HTTP ${res.status}${detail ? `: ${detail}` : ''}`, res.status, retryable, moderated)
    }

    if (!res || !res.ok) {
      throw new Error(`OpenRouter FLUX returned HTTP ${res?.status ?? 'unknown'}`)
    }

    const rawBody = await res.text()
    let data: { data?: Array<{ b64_json?: string; b64Json?: string }>; usage?: { cost?: number }; error?: { message?: string } }
    try {
      data = JSON.parse(rawBody) as typeof data
    } catch {
      throw new Error(`OpenRouter FLUX returned non-JSON response (HTTP ${res.status}).`)
    }

    // Log chi phí thực tế nếu có để debug billing
    if (data.usage?.cost !== undefined) {
      console.info(`[AI Extract] FLUX garment item cost=$${data.usage.cost.toFixed(6)}`)
    }

    // Nếu API trả về lỗi trong body (HTTP 200 nhưng có error field) thì throw ngay — không mất phí thực sự
    if (data.error?.message) {
      throw new Error(`OpenRouter FLUX error: ${data.error.message}`)
    }

    const firstItem = data.data?.[0] as { b64_json?: string; b64Json?: string; url?: string } | undefined
    const b64 = firstItem?.b64_json || firstItem?.b64Json
    let outputBuffer: Buffer | null = null

    if (b64 && b64.length <= MAX_GENERATED_BASE64_CHARS) {
      outputBuffer = Buffer.from(b64, 'base64')
    } else if (firstItem?.url && typeof firstItem.url === 'string') {
      try {
        const imgRes = await this.fetchImpl(firstItem.url)
        if (imgRes.ok) {
          outputBuffer = Buffer.from(await imgRes.arrayBuffer())
        }
      } catch (err) {
        console.warn(`[AI Extract] Failed to download image from OpenRouter URL: ${String(err)}`)
      }
    }

    if (!outputBuffer || outputBuffer.length === 0 || outputBuffer.length > MAX_GENERATED_IMAGE_BYTES) {
      throw new Error('OpenRouter FLUX returned empty or invalid image payload.')
    }

    // Dùng Sharp để validate và chuyển đổi bất kỳ định dạng nào (PNG/JPEG/WebP/AVIF) về PNG chuẩn
    // Tránh trường hợp FLUX trả về WebP hoặc định dạng khác làm code cũ ném lỗi dù ảnh hợp lệ
    let pngBuffer: Buffer
    try {
      const meta = await sharp(outputBuffer).metadata()
      if (!meta.width || !meta.height || meta.width < 4 || meta.height < 4) {
        throw new Error(`Image dimensions too small: ${meta.width}x${meta.height}`)
      }
      pngBuffer = await sharp(outputBuffer).png().toBuffer()
      console.info(`[AI Extract] FLUX image OK format=${meta.format} size=${outputBuffer.length} -> png`)
    } catch (sharpErr) {
      throw new Error(`OpenRouter FLUX returned an image Sharp cannot decode: ${sharpErr instanceof Error ? sharpErr.message : String(sharpErr)}`)
    }

    const key = await this.images.save(pngBuffer, 'image/png')

    return {
      id: randomUUID(),
      category: item.category,
      name: item.name,
      description: item.description,
      studioImageUrl: this.images.publicUrl(key),
      isAiGenerated: true,
      attributes: sanitizeGarmentAttributes(item.rawAttributes, item.category, item.isFallback ? 'inferred' : 'vision'),
    }
  }

  private async generateMockExtraction(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory,
  ): Promise<ExtractedGarment[]> {
    const key = await this.images.save(imageBuffer, mimeType)
    const url = this.images.publicUrl(key)

    return [
      {
        id: randomUUID(),
        category: defaultCategory,
        name: `${DEFAULT_CATEGORY_NAMES[defaultCategory]} Studio`,
        description: `Mock studio product for ${defaultCategory}`,
        studioImageUrl: url,
        isAiGenerated: true,
        attributes: sanitizeGarmentAttributes(null, defaultCategory, 'inferred'),
      },
    ]
  }
}
