import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { GARMENT_CATEGORIES, parseGarmentNames, type GarmentCategory, type GarmentNames } from './garment.js'
import { ALL_ATTRIBUTE_FIELDS, SUBTYPES_BY_CATEGORY, sanitizeGarmentAttributes, type AttributeField, type GarmentAttributes } from './garment-attributes.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { AiQueueBusyError, outfitItemsSemaphore, singleItemSemaphore } from '../providers/ai-concurrency.js'
import type { SpendingCeiling } from '../providers/spending-ceiling.js'
import { ImageProviderError } from '../providers/image-provider-error.js'
import { sendWithVilaoSize, vilaoSizes } from '../providers/vilao-size.js'

export type ExtractedGarment = {
  id: string
  category: GarmentCategory
  name: string
  /** Tên bằng cả tiếng Việt và tiếng Anh (khi model trả đủ). */
  names?: GarmentNames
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

/** Lỗi HTTP khi vẽ ảnh sản phẩm (OpenRouter hoặc Vilao); `retryable` cho lỗi tạm thời, `moderated` khi bị kiểm duyệt chặn. */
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
  /** Model chấm thuộc tính đồ cũ (rẻ hơn); thiếu thì dùng OPENROUTER_TAGGING_MODEL rồi tới model vision. */
  taggingModel?: string
  /** Mức suy luận khi chấm thuộc tính (none|minimal|low|medium|high); thiếu thì đọc OPENROUTER_TAGGING_REASONING, trống = không gửi. */
  taggingReasoning?: string
  /** Khoá Vilao; có cùng `vilaoTaggingModel` thì việc chấm thuộc tính gọi Vilao thay OpenRouter. Thiếu thì đọc VILAO_API_KEY. */
  vilaoApiKey?: string
  /** Tên model chấm thuộc tính bên Vilao (vd. ktv/gpt-5.6-terra); thiếu thì đọc VILAO_TAGGING_MODEL. */
  vilaoTaggingModel?: string
  /** Tên model nhận diện món bên Vilao (vd. gem/gemini-3.6-flash); có cùng `vilaoApiKey` thì bước nhận diện gọi Vilao. Thiếu thì đọc VILAO_VISION_MODEL. */
  vilaoVisionModel?: string
  /** Model Vilao vẽ ảnh sản phẩm ở luồng "Thêm 1 món" (vd. dw/xai/grok-imagine-image); thiếu thì đọc VILAO_SINGLE_ITEM_IMAGE_MODEL, trống = FLUX. */
  vilaoSingleItemImageModel?: string
  /** Model Vilao vẽ ảnh sản phẩm khi tách món từ ảnh outfit; thiếu thì đọc VILAO_OUTFIT_ITEM_IMAGE_MODEL, trống = FLUX. */
  vilaoOutfitItemImageModel?: string
  isMock?: boolean
  /** Trần chi phí chung, tính từng lời gọi model khi tách đồ (không tính việc chấm thuộc tính). */
  spendingCeiling?: SpendingCeiling
  fetchImpl?: typeof fetch
}

export type ExtractTargetsOptions = {
  /** Chỉ tách 1 món đúng loại `defaultCategory` (luồng "Thêm món đồ"), không tách cả bộ. */
  single?: boolean
  extractOutfit?: boolean
  extractAccessories?: boolean
  maxItems?: number
  /** Ngôn ngữ giao diện của người dùng: tên món được đặt bằng ngôn ngữ này (mặc định tiếng Việt). */
  language?: NameLanguage
  /** Nhận các món đã lưu ảnh nhưng cả lượt tách bị huỷ, để nơi gọi xoá ảnh. */
  onAbandoned?: (items: ExtractedGarment[]) => void
}

export type NameLanguage = 'vi' | 'en'

/** Đọc ngôn ngữ đặt tên từ request; giá trị lạ hoặc thiếu (bản app cũ) thì dùng tiếng Việt. */
export const parseNameLanguage = (value: unknown): NameLanguage => (value === 'en' ? 'en' : 'vi')

/** Loại dễ bị model gọi lẫn nhau: chọn "Áo" mà model thấy áo khoác (hoặc váy liền) vẫn nhận, giữ loại người dùng chọn. */
const RELATED_CATEGORIES: Partial<Record<GarmentCategory, readonly GarmentCategory[]>> = {
  tops: ['outerwear', 'onepiece'],
  outerwear: ['tops'],
  onepiece: ['tops', 'bottoms'],
  bottoms: ['onepiece'],
}

const DEFAULT_CATEGORY_NAMES: Record<GarmentCategory, string> = {
  tops: 'Áo trong',
  outerwear: 'Áo khoác',
  bottoms: 'Quần',
  onepiece: 'Đồ một mảnh',
  shoes: 'Giày',
  accessories: 'Phụ kiện',
}

const DEFAULT_CATEGORY_NAMES_EN: Record<GarmentCategory, string> = {
  tops: 'Top',
  outerwear: 'Jacket',
  bottoms: 'Bottoms',
  onepiece: 'One-piece',
  shoes: 'Shoes',
  accessories: 'Accessory',
}

const defaultName = (category: GarmentCategory, language: NameLanguage = 'vi') =>
  (language === 'en' ? DEFAULT_CATEGORY_NAMES_EN : DEFAULT_CATEGORY_NAMES)[category] || (language === 'en' ? 'Item' : 'Món đồ')

const defaultNames = (category: GarmentCategory): GarmentNames => ({ vi: defaultName(category, 'vi'), en: defaultName(category, 'en') })

/** L21: tên mặc định theo loại (vd. "Áo trong", "Top") để router đánh số khi tủ đã có món trùng tên. */
export const isDefaultGarmentName = (category: GarmentCategory, name: string) =>
  name === defaultName(category, 'vi') || name === defaultName(category, 'en')

const DEFAULT_CATEGORY_DESCRIPTIONS: Record<GarmentCategory, string> = {
  tops: 'top clothing item: shirt, t-shirt, sweater, or blouse',
  outerwear: 'outerwear garment: jacket, blazer, coat, or cardigan',
  bottoms: 'bottom garment: pants, jeans, trousers, shorts, or skirt',
  onepiece: 'one-piece garment covering torso and legs: dress, gown, jumpsuit, kimono, or robe',
  shoes: 'footwear shown as one matching left-and-right pair: shoes, sneakers, boots, or sandals',
  accessories: 'fashion accessories: necklace, watch, bag, hat, or glasses',
}

/** Món luôn đi theo đôi (giày dép, tất, hoa tai, găng tay): ảnh sản phẩm phải có đủ một đôi. */
const PAIRED_ITEM_PATTERN = /giày|giầy|dép|guốc|sandal|sneaker|boot|bốt|shoe|loafer|slipper|heel|tất|vớ|sock|hoa tai|khuyên|bông tai|earring|ear stud|găng|glove|mitten|(^|\s)đôi(\s|$)|\bpair\b/i
export const isPairedItem = (item: { category: GarmentCategory; name: string; description?: string; pair?: boolean }) =>
  item.pair === true || item.category === 'shoes' || PAIRED_ITEM_PATTERN.test(`${item.name} ${item.description ?? ''}`)

/** Hai món cùng loại có khung chồng nhau từ mức này trở lên là model liệt kê trùng một món. */
const DUPLICATE_BOX_IOU = 0.8

type Box2d = [number, number, number, number]

/** Tỉ lệ giao trên hợp (IoU) của hai khung [ymin, xmin, ymax, xmax]. */
export function boxIoU(a: Box2d, b: Box2d): number {
  const height = Math.min(a[2], b[2]) - Math.max(a[0], b[0])
  const width = Math.min(a[3], b[3]) - Math.max(a[1], b[1])
  if (height <= 0 || width <= 0) return 0
  const intersection = height * width
  const area = (box: Box2d) => (box[2] - box[0]) * (box[3] - box[1])
  return intersection / (area(a) + area(b) - intersection)
}

const unionBox = (a: Box2d, b: Box2d): Box2d =>
  [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]

/** Tên so sánh được: bỏ dấu tiếng Việt, chữ thường, chỉ giữ chữ và số. */
const comparableName = (name: string) =>
  name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]/g, '')

/**
 * Lưới an toàn sau prompt: bỏ món model liệt kê trùng. Không còn giới hạn mỗi loại một món,
 * nên áo sơ mi mặc ngoài áo thun hay hai túi khác nhau vẫn được giữ.
 * - Cùng loại, khung gần như trùng khít (IoU ≥ 0.8): cùng một món.
 * - Cùng loại, không có khung để so: trùng tên (bỏ dấu) là cùng một món.
 * - Đồ theo đôi cùng loại, cùng tên (vd. chiếc giày trái và phải tách riêng): gộp thành một đôi, khung bao cả hai.
 * Món đứng trước (nổi bật hơn) được giữ.
 */
export function dedupeTargets(targets: GarmentTarget[]): GarmentTarget[] {
  const kept: GarmentTarget[] = []
  for (const target of targets) {
    const name = comparableName(target.name)
    const duplicate = kept.find((existing) => {
      if (existing.category !== target.category) return false
      if (existing.box_2d && target.box_2d && boxIoU(existing.box_2d, target.box_2d) >= DUPLICATE_BOX_IOU) return true
      const sameName = name !== '' && comparableName(existing.name) === name
      if (!sameName) return false
      return !existing.box_2d || !target.box_2d || isPairedItem(existing) || isPairedItem(target)
    })
    if (!duplicate) {
      kept.push(target)
      continue
    }
    if ((isPairedItem(duplicate) || isPairedItem(target)) && duplicate.box_2d && target.box_2d) {
      duplicate.box_2d = unionBox(duplicate.box_2d, target.box_2d)
      duplicate.pair = true
    }
  }
  return kept
}

const OPENROUTER_IMAGE_API_URL = 'https://openrouter.ai/api/v1/images'
const OPENROUTER_CHAT_API_URL = 'https://openrouter.ai/api/v1/chat/completions'
const VILAO_CHAT_API_URL = 'https://api.vilao.ai/v1/chat/completions'
const VILAO_IMAGE_EDIT_URL = 'https://api.vilao.ai/v1/images/edits'
const VILAO_IMAGE_GENERATION_URL = 'https://api.vilao.ai/v1/images/generations'
/** Trần kỹ thuật số món tách từ một ảnh (gói Max). Hạn mức từng gói nằm ở entitlements.extractItemsPerPhoto. */
export const MAX_DETECTED_TARGETS = 20
/** Số món vẽ ảnh cùng lúc trong một lần tách; vẫn đi qua semaphore chung của máy chủ. */
const parsedExtractConcurrency = Number(process.env.AI_EXTRACT_CONCURRENCY ?? 2)
const EXTRACT_CONCURRENCY = Number.isInteger(parsedExtractConcurrency) && parsedExtractConcurrency > 0 ? parsedExtractConcurrency : 2
const MAX_GENERATED_IMAGE_BYTES = 20 * 1024 * 1024
const MAX_GENERATED_BASE64_CHARS = Math.ceil(MAX_GENERATED_IMAGE_BYTES / 3) * 4

export type GarmentTarget = {
  category: GarmentCategory
  name: string
  names?: GarmentNames
  description: string
  box_2d?: [number, number, number, number] // [ymin, xmin, ymax, xmax] on 0-1000 scale
  /** Model vision báo món này đi theo đôi (giày, tất, khuyên tai, găng): ảnh sản phẩm phải có đủ hai chiếc. */
  pair?: boolean
  /** Món mặc định khi bước nhận diện không ra kết quả (không phải món AI thật sự thấy). */
  isFallback?: boolean
  /** Model vision được cấu hình nhưng lỗi lúc chạy (HTTP lỗi, trả rỗng, JSON hỏng): khác với "xem rồi không thấy gì". */
  visionFailed?: boolean
}

/** Mô tả từng trường thuộc tính (dùng cho cả tách đồ lẫn phân tích lại đồ cũ); phân tích lại chỉ gửi trường cần hỏi. */
const ATTRIBUTE_FIELD_INSTRUCTIONS: Record<AttributeField, string> = {
  styles: `- "styles": 1-3 of "casual","street","sport","office","formal","party","traditional","cosplay","loungewear" (e.g. a football jersey is "sport"; kimono, hakama, hanfu, áo dài are "traditional"; a suit jacket is "office"/"formal"). "traditional" is ONLY for ethnic/national dress. Single-occasion costumes and uniforms (graduation gowns, academic or judge robes, choir robes, mascot or stage costumes) are "cosplay", never "traditional".`,
  formality: `- "formality": 1 (gym/sleepwear) to 5 (black-tie / ceremonial).`,
  warmth: `- "warmth": 1 (tank top, shorts, sandals) to 5 (down jacket, heavy winter boots).`,
  colors: `- "colors": 1-3 short English color names of the item's own material, largest area first (e.g. "black","off-white","navy","light blue","olive","burgundy","camel"). Ignore the background, shadows, labels and hangers. For a multicolor print list its main colors.`,
  pattern: `- "pattern": one of "solid","striped","checked","floral","graphic","print","other". "checked" covers plaid, gingham and houndstooth; "graphic" is a logo, text or picture placed on a plain base; "print" is an all-over non-floral print (dots, animal, paisley, camo). Small logos on a plain item stay "solid".`,
  seasons: `- "seasons": any of "spring","summer","autumn","winter" the item suits.`,
  coverage: `- "coverage": body zones the item occupies, from "head","neck","torso","arms","waist","legs","feet","hands","carry" (carry = bags held/worn). A dress or kimono is ["torso","arms","legs"]; a belt or obi is ["waist"]; a hat is ["head"].`,
  layer: `- "layer": for items covering the torso only: "base" (worn against the body: shirt, t-shirt, dress), "mid" (sweater, vest, cardigan worn over a base), "outer" (jacket, coat, haori). Use null for bottoms, shoes and accessories.`,
  subType: `- "subType": the single closest value from the group that matches the kind of product shown:
${Object.entries(SUBTYPES_BY_CATEGORY).map(([group, values]) => `  ${group}: ${values.map((value) => `"${value}"`).join(',')}`).join('\n')}
  Tell apart: "vest" is any sleeveless layer worn over a top (sweater vest, suit waistcoat, puffer or utility gilet), never "tank_top" or "other"; a "coat" or "trench" has a collar/lapels, a structured shoulder and buttons or a belt and reaches the hip or longer, while a "cardigan" is soft knitwear, even when oversized; "trousers" have a waistband, pockets or a front crease and drape away from the leg, while "leggings" are skin-tight stretch fabric with no fly or pockets; "flip_flops" have only a thong strap between the toes, "sandals" have straps across the foot or ankle; "heels" (including block heels) are low-cut shoes that leave the ankle bare, "boots" cover the ankle or higher.
  Use "other" only when nothing in the matching group fits.`,
  fit: `- "fit": "tight","regular" or "loose" (how close it sits to the body).`,
  length: `- "length": for tops/outerwear/onepieces: "crop" (above the waist), "regular" (hip), "long" (past the hips/knees); for bottoms: "long" only when the hem reaches or drags on the floor, otherwise "regular" ("crop" for cropped/short legs).`,
  material: `- "material": the main outer material (for shoes the upper), one of "linen","cotton","denim","wool","leather","silk","synthetic","knit","fleece","other". Cotton twill, canvas and gabardine (chinos, trench coats) are "cotton"; nylon, polyester, satin-look and puffer shells are "synthetic"; use "silk" only for a clearly silky dress fabric with a liquid sheen; faux leather and suede count as "leather"; sweaters and knitwear are "knit". Use "silk" also for a smooth, lustrous drape (silk caftans, blouses, scarves, slip dresses), and "linen" for a dry, matte, slightly slubby weave with visible creases; do not default these to "synthetic" or "cotton".`,
  waterproof: `- "waterproof": true only when the item is clearly water-resistant (rain jacket, rubber boots); otherwise false.`,
  patternScale: `- "patternScale": "solid", "small" (fine stripes, small dots) or "large" (big florals, bold graphics).`,
}

const attributeInstructions = (fields: readonly AttributeField[] = ALL_ATTRIBUTE_FIELDS) =>
  fields.map((field) => ATTRIBUTE_FIELD_INSTRUCTIONS[field]).join('\n')

/** Một món cần chấm thuộc tính trong lần gọi gộp. */
export type AttributeAnalysisInput = {
  buffer: Buffer
  mimeType: string
  category: GarmentCategory
  fields: AttributeField[]
}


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
  for (const [pattern, category] of CATEGORY_ALIASES) if (pattern.test(value)) return category
  return null
}

export async function cropGarmentBox(
  imageBuffer: Buffer,
  box: [number, number, number, number],
): Promise<Buffer> {
  const image = sharp(imageBuffer)
  const meta = await image.metadata()
  const width = meta.width ?? 1000
  const height = meta.height ?? 1000

  const rawTop = Math.floor((box[0] / 1000) * height)
  const rawLeft = Math.floor((box[1] / 1000) * width)
  const rawBottom = Math.ceil((box[2] / 1000) * height)
  const rawRight = Math.ceil((box[3] / 1000) * width)

  const rawW = Math.max(30, rawRight - rawLeft)
  const rawH = Math.max(30, rawBottom - rawTop)

  // Thêm 15% padding để không bị chém lẹm vào viền món đồ
  const padX = Math.round(rawW * 0.15)
  const padY = Math.round(rawH * 0.15)

  let left = Math.max(0, rawLeft - padX)
  let top = Math.max(0, rawTop - padY)
  let right = Math.min(width, rawRight + padX)
  let bottom = Math.min(height, rawBottom + padY)

  let cropW = Math.max(30, right - left)
  let cropH = Math.max(30, bottom - top)

  // Tối thiểu 256px để model vẽ ảnh không từ chối vì ảnh tham chiếu quá nhỏ
  const MIN_DIM = 256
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
  const y1 = Number(val[0])
  const x1 = Number(val[1])
  const y2 = Number(val[2])
  const x2 = Number(val[3])
  if (isNaN(y1) || isNaN(x1) || isNaN(y2) || isNaN(x2)) return undefined
  if (y2 <= y1 || x2 <= x1) return undefined
  // Nếu tọa độ ở thang 0..1 (float), đổi sang 0..1000
  if (y2 <= 1.0 && x2 <= 1.0 && (y2 > 0 || x2 > 0)) {
    return [Math.round(y1 * 1000), Math.round(x1 * 1000), Math.round(y2 * 1000), Math.round(x2 * 1000)]
  }
  return [Math.round(y1), Math.round(x1), Math.round(y2), Math.round(x2)]
}

/**
 * OpenRouter cũng trả 403 khi key hết hạn mức chi tiêu hoặc tài khoản hết credit ("Key limit
 * exceeded"). Đó là lỗi cấu hình của máy chủ, không phải ảnh bị kiểm duyệt: dừng cả lượt tách
 * (máy chủ hoàn lượt) và báo rõ, thay vì đánh dấu từng món là bị chặn.
 */
const QUOTA_ERROR_PATTERN = /key limit|limit exceeded|insufficient (credits|balance)|out of credits|credit limit|requires more credits/i

/** Model vision lỗi lúc chạy (cả hai luồng): lỗi tạm thời, máy chủ hoàn toàn bộ lượt đã giữ. */
const visionUnavailableError = () => new ImageProviderError(
  'provider_unavailable',
  503,
  'Chưa nhận diện được ảnh lúc này. Lượt của bạn đã được hoàn lại, vui lòng thử lại sau.',
)

const quotaError = (source: string, status: number, detail: string) => {
  console.error(`[AI Extract] ${source} quota exhausted (HTTP ${status}): ${detail}. Raise the provider key limit or add credits.`)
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

const REASONING_LEVELS = ['none', 'minimal', 'low', 'medium', 'high'] as const

/**
 * Tham số `reasoning` của OpenRouter cho mức đã cấu hình. Dòng Gemini 3.x thường bật suy luận mặc định,
 * token suy luận tính giá đầu ra; việc chấm thuộc tính không cần nên đặt thấp để tiết kiệm.
 * Giá trị lạ hoặc trống: không gửi (giữ mặc định của model).
 */
export const reasoningParam = (level: string | undefined): Record<string, unknown> | undefined => {
  const normalized = level?.trim().toLowerCase()
  if (!normalized || !(REASONING_LEVELS as readonly string[]).includes(normalized)) return undefined
  return normalized === 'none' ? { enabled: false, exclude: true } : { effort: normalized, exclude: true }
}

/** Đọc body tối đa `maxBytes`; vượt thì huỷ luồng và trả null (không giữ cả ảnh lớn trong RAM). */
const readBodyCapped = async (response: Response, maxBytes: number): Promise<Buffer | null> => {
  const declared = Number(response.headers.get('content-length'))
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel().catch(() => undefined)
    return null
  }
  if (!response.body) return Buffer.from(await response.arrayBuffer())
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  return Buffer.concat(chunks)
}

/** Tên tiếng Anh cho prompt vẽ ảnh: model vẽ hiểu tiếng Việt kém, tên tiếng Việt có thể khiến nó vẽ sai món. */
const englishSubject = (item: GarmentTarget) => {
  const en = item.names?.en?.trim()
  if (en) return en
  return /^[\x20-\x7e]+$/.test(item.name) ? item.name.trim() : defaultName(item.category, 'en')
}

/**
 * Prompt vẽ ảnh flat-lay của một món: mô tả hình ảnh cụ thể, khẳng định (FLUX không có
 * negative prompt, liệt kê dài "no …" dễ phản tác dụng), giữ đúng chi tiết món theo ảnh tham chiếu.
 * `textOnly`: không có ảnh tham chiếu (bị kiểm duyệt chặn) nên không nhắc tới ảnh tham chiếu.
 */
export function buildFlatlayPrompt(item: GarmentTarget, textOnly = false): string {
  const subject = englishSubject(item)
  const description = item.description.trim().replace(/\s+/g, ' ').replace(/[.\s]+$/, '')
  const paired = isPairedItem(item)
  const what = paired ? `one matching pair of ${subject}` : `a single ${subject}`
  const fidelity = textOnly
    ? `Show the complete item exactly as described: same colors, pattern, print, text and logos, fabric texture, cut, length and details.`
    : `Recreate this exact ${subject} from the reference photo, keeping the same colors and shades, pattern and print placement, any text and logos, fabric texture, cut, length and every construction detail. The reference may show it worn by a person or next to other items; take only this ${subject}. Show the whole item, completing any part that is hidden, folded or cut off in the reference so it matches the visible design.`
  const layout = paired
    ? `The left piece and the right piece of the pair lie side by side, mirror images of each other, both fully visible and not overlapping.`
    : `The item lies flat, front side up, neatly smoothed and symmetrical, keeping its natural shape.`
  return [
    `Flat lay e-commerce product photo of ${what}: ${description}.`,
    fidelity,
    layout,
    `Centered with even margins, photographed from directly above on a seamless pure white background, soft even studio lighting with a faint natural shadow, sharp focus on fabric texture.`,
    paired
      ? `The photo contains only this one pair, with no person, feet, mannequin, tags, packaging, props or added text.`
      : `The photo contains only this one item, with no person, body, mannequin, hanger, tags, packaging, props or added text.`,
  ].join(' ')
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
   * Như extractAndGenerate, kèm danh sách món nhận ra được nhưng không vẽ được ảnh sản phẩm.
   * Món lỗi bị bỏ hẳn (không lưu ảnh cắt thô) để máy chủ hoàn lượt và app báo cho người dùng.
   */
  async extractWithReport(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory = 'tops',
    extractOptions?: ExtractTargetsOptions,
  ): Promise<ExtractionReport> {
    if (this.options.isMock) {
      return { items: await this.generateMockExtraction(imageBuffer, mimeType, defaultCategory, extractOptions?.language), failed: [] }
    }

    // Người dùng chọn số món (trong hạn mức gói): model vision chỉ nhận diện chừng ấy món nổi bật nhất.
    const requestedLimit = extractOptions?.maxItems
    const language = extractOptions?.language ?? 'vi'
    const targetLimit = Number.isInteger(requestedLimit) && Number(requestedLimit) >= 0
      ? Math.min(MAX_DETECTED_TARGETS, Number(requestedLimit))
      : MAX_DETECTED_TARGETS

    let targets: GarmentTarget[]
    if (extractOptions?.single) {
      // Thêm đúng 1 món theo loại người dùng chọn: ảnh có lộ món khác (quần, giày…) cũng bỏ qua.
      // Vẫn nhận diện cả ảnh để lấy tên, mô tả và khung đúng của món thuộc loại đó.
      const detected = await this.detectGarmentsWithVision(imageBuffer, mimeType, defaultCategory, MAX_DETECTED_TARGETS, language)
      const seen = detected.filter((target) => !target.isFallback)
      // Model đã xem ảnh: chỉ nhận món đúng loại (hoặc loại gần, vd. áo ↔ áo khoác), giữ loại người dùng chọn.
      // Không thấy món nào phù hợp thì báo lại, không lấy cả ảnh để model tự vẽ ra một món không có thật.
      // Model vision lỗi lúc chạy: dừng và hoàn lượt (người dùng thử lại), không lấy cả ảnh cho model tự vẽ.
      // Chỉ khi máy chủ không cấu hình model vision (môi trường dev) mới dùng cả ảnh như trước.
      if (seen.length === 0 && detected.some((target) => target.visionFailed)) throw visionUnavailableError()
      const match = seen.find((target) => target.category === defaultCategory)
        ?? seen.find((target) => RELATED_CATEGORIES[defaultCategory]?.includes(target.category))
      if (!match && (detected.length === 0 || seen.length > 0)) {
        return { items: [], failed: [{ category: defaultCategory, name: 'Món đồ trong ảnh', reason: 'not_detected' }] }
      }
      targets = [match ? { ...match, category: defaultCategory } : this.createFallbackTarget(defaultCategory, false, language)]
    } else if (extractOptions && (extractOptions.extractOutfit !== undefined || extractOptions.extractAccessories !== undefined)) {
      targets = this.getTargetGarments(defaultCategory, extractOptions)
    } else {
      targets = await this.detectGarmentsWithVision(imageBuffer, mimeType, defaultCategory, targetLimit, language)
      // Tách cả bộ mà AI không nhận ra món nào: đừng bịa một "Áo trong" từ cả ảnh (model vẽ gần như
      // chắc chắn hỏng hoặc bị chặn vì ảnh có người). Báo lại để người dùng thử ảnh khác.
      if (targets.every((target) => target.isFallback)) {
        // Model vision lỗi lúc chạy: báo "thử lại sau" (lượt được hoàn), không nói nhầm là ảnh không có đồ.
        if (targets.some((target) => target.visionFailed)) throw visionUnavailableError()
        return { items: [], failed: [{ category: defaultCategory, name: 'Món đồ trong ảnh', reason: 'not_detected' }] }
      }
    }

    targets = targets.slice(0, targetLimit)

    // Vẽ ảnh song song tối đa EXTRACT_CONCURRENCY món, mỗi món vẫn qua hàng đợi của luồng này
    // (dùng chung giữa các người dùng) để bảo vệ RAM instance. Kết quả giữ đúng thứ tự model vision trả về.
    const outcomes: Array<{ generated?: ExtractedGarment; failure?: FailedExtraction }> = new Array(targets.length)
    const single = Boolean(extractOptions?.single)
    // Mỗi luồng một hàng đợi riêng (xem ai-concurrency.ts).
    const imageQueue = single ? singleItemSemaphore : outfitItemsSemaphore
    let nextIndex = 0
    let fatalError: unknown = null

    const generateOne = async (item: GarmentTarget): Promise<{ generated?: ExtractedGarment; failure?: FailedExtraction }> => {
      try {
        let generated: ExtractedGarment
        try {
          generated = await imageQueue.run(() => this.generateWithFlux(item, imageBuffer, mimeType, false, single))
        } catch (err) {
          // Ảnh cắt (thường lẫn cả người) bị kiểm duyệt chặn: vẽ lại flat-lay chỉ từ mô tả của
          // model vision (màu, chất liệu, dáng). Giống món gốc kém hơn nhưng vẫn đúng món.
          if (!(err instanceof FluxRequestError && err.moderated)) throw err
          console.warn(`[AI Extract] Reference for "${item.name}" was moderated; regenerating from description only.`)
          generated = await imageQueue.run(() => this.generateWithFlux(item, imageBuffer, mimeType, true, single))
        }
        return { generated }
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
          `[AI Extract] Item image generation failed for "${item.name}"; skipped.` +
          ` Reason: ${reason}` +
          (chargedLikely ? ' [WARNING: API may have charged for this request]' : ' [No charge expected]'),
        )
        // Không lưu ảnh cắt thô làm "món đồ": người dùng tưởng AI vẽ ra như vậy và mất lượt oan.
        return {
          failure: {
            category: item.category,
            name: item.name,
            reason: err instanceof FluxRequestError && err.moderated ? 'moderated' : 'failed',
          },
        }
      }
    }

    const worker = async () => {
      while (fatalError === null && nextIndex < targets.length) {
        const index = nextIndex++
        try {
          outcomes[index] = await generateOne(targets[index]!)
        } catch (err) {
          // Hàng đợi đầy hoặc hết hạn mức: dừng nhận món mới, báo lỗi để máy chủ hoàn toàn bộ lượt.
          fatalError ??= err
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(EXTRACT_CONCURRENCY, targets.length) }, worker))
    if (fatalError !== null) {
      extractOptions?.onAbandoned?.(outcomes.flatMap((outcome) => outcome?.generated ? [outcome.generated] : []))
      throw fatalError
    }

    const results: ExtractedGarment[] = []
    const failed: FailedExtraction[] = []
    for (const outcome of outcomes) {
      if (outcome?.generated) results.push(outcome.generated)
      else if (outcome?.failure) failed.push(outcome.failure)
    }

    // Nhiều món từ cùng một ảnh outfit: gắn chung một mã bộ để bộ máy gợi ý ưu tiên mặc lại nguyên bộ.
    if (results.length > 1) {
      const setId = randomUUID()
      for (const result of results) result.attributes = { ...result.attributes, setId }
    }
    return { items: results, failed }
  }

  /**
   * Chấm thuộc tính cho nhiều món đã có trong tủ trong MỘT lần gọi model (ảnh sản phẩm đã tách nền,
   * đã thu nhỏ). Trả mảng cùng thứ tự đầu vào; phần tử null = không đọc được món đó.
   * Model chỉ nhìn ảnh: không đưa tên/loại người dùng đặt vào prompt vì chúng có thể sai;
   * `category` chỉ dùng để lấp trường model bỏ trống khi làm sạch kết quả.
   * Dùng model riêng cho việc chấm (OPENROUTER_TAGGING_MODEL, mặc định = model vision): việc này
   * đơn giản hơn tách đồ nhiều, model rẻ là đủ.
   */
  async analyzeGarments(inputs: AttributeAnalysisInput[]): Promise<Array<GarmentAttributes | null>> {
    if (!inputs.length) return []
    // Mock đánh dấu 'vision' như kết quả thật, để bộ chấm không chọn lại món này mãi (món 'inferred' là món chờ chấm).
    if (this.options.isMock) return inputs.map((input) => sanitizeGarmentAttributes(null, input.category, 'vision'))
    // Đặt đủ VILAO_API_KEY + VILAO_TAGGING_MODEL thì chấm qua Vilao (API kiểu OpenAI, rẻ hơn); không thì OpenRouter.
    const vilaoKey = this.options.vilaoApiKey || process.env.VILAO_API_KEY
    const vilaoModel = this.options.vilaoTaggingModel || process.env.VILAO_TAGGING_MODEL
    const useVilao = Boolean(vilaoKey && vilaoModel)
    const apiKey = useVilao ? vilaoKey : this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = useVilao
      ? vilaoModel
      : this.options.taggingModel || process.env.OPENROUTER_TAGGING_MODEL || this.options.visionModel || process.env.OPENROUTER_VISION_MODEL
    if (!apiKey || !model) return inputs.map(() => null)
    // Tham số `reasoning` là riêng của OpenRouter; với Vilao để model dùng mặc định.
    const reasoning = useVilao ? undefined : reasoningParam(this.options.taggingReasoning ?? process.env.OPENROUTER_TAGGING_REASONING)

    // Cả lượt hỏi chung một danh sách trường (hợp của các món); khi gộp chỉ lấy trường từng món cần.
    const wanted = new Set(inputs.flatMap((input) => input.fields))
    const fields = ALL_ATTRIBUTE_FIELDS.filter((field) => wanted.has(field))
    const systemPrompt = `You are a fashion catalog tagger. You receive ${inputs.length} product image(s) from a user's wardrobe, labelled "Image 1", "Image 2"… in order. Each image shows ONE product (a pair of shoes or socks counts as one product) on a plain background.
Rules:
- Judge every attribute ONLY from what is visible in that image; never mix information between images.
- Use only the exact values listed below (lowercase, same spelling). Do not invent new values.
- Fill every field. When unsure, pick the most likely listed value instead of leaving the field out.
For each image return "attributes" with these fields:
${attributeInstructions(fields)}
Return strictly one JSON object and nothing else, with exactly one entry per image, in order:
{ "items": [ { "index": 1, "attributes": { ${fields.map((field) => `"${field}": …`).join(', ')} } } ] }`

    const content: Array<Record<string, unknown>> = []
    inputs.forEach((input, index) => {
      content.push({ type: 'text', text: `Image ${index + 1}` })
      content.push({ type: 'image_url', image_url: { url: `data:${input.mimeType};base64,${input.buffer.toString('base64')}` } })
    })

    const res = await this.fetchImpl(useVilao ? VILAO_CHAT_API_URL : OPENROUTER_CHAT_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(useVilao ? {} : { 'HTTP-Referer': 'https://fitting-room.local', 'X-Title': 'Fitting Room Garment Tagger' }),
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content },
        ],
        response_format: { type: 'json_object' },
        ...(reasoning ? { reasoning } : {}),
      }),
      signal: AbortSignal.timeout(30_000 + inputs.length * 5_000),
    })
    if (!res.ok) {
      const detail = await readErrorDetail(res)
      if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('Vision', res.status, detail)
      console.warn(`[Vision AI] Tagging HTTP ${res.status}: ${detail}`)
      return inputs.map(() => null)
    }
    const json = await res.json() as { choices?: Array<{ message?: { content?: string } }> }
    const text = json.choices?.[0]?.message?.content?.trim()
    if (!text) return inputs.map(() => null)
    let entries: unknown[]
    try {
      const parsed = JSON.parse(text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')) as unknown
      entries = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { items?: unknown }).items)
          ? (parsed as { items: unknown[] }).items
          // Một ảnh mà model trả thẳng { attributes } thay vì mảng.
          : inputs.length === 1 ? [parsed] : []
    } catch {
      console.warn('[Vision AI] Tagging returned invalid JSON')
      return inputs.map(() => null)
    }
    const byIndex = new Map<number, unknown>()
    entries.forEach((entry, position) => {
      const record = entry && typeof entry === 'object' ? entry as { index?: unknown; attributes?: unknown } : null
      if (!record) return
      const index = typeof record.index === 'number' && Number.isInteger(record.index) ? record.index - 1 : position
      if (index >= 0 && index < inputs.length && !byIndex.has(index)) byIndex.set(index, record.attributes ?? record)
    })
    return inputs.map((input, index) => byIndex.has(index)
      ? sanitizeGarmentAttributes(byIndex.get(index), input.category, 'vision')
      : null)
  }

  private async detectGarmentsWithVision(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory,
    maxItems: number = MAX_DETECTED_TARGETS,
    language: NameLanguage = 'vi',
  ): Promise<GarmentTarget[]> {
    const limit = Math.max(1, Math.min(MAX_DETECTED_TARGETS, maxItems))
    // Đặt đủ VILAO_API_KEY + VILAO_VISION_MODEL thì nhận diện qua Vilao; không thì OpenRouter như cũ.
    const vilaoKey = this.options.vilaoApiKey || process.env.VILAO_API_KEY
    const vilaoModel = this.options.vilaoVisionModel || process.env.VILAO_VISION_MODEL
    const useVilao = Boolean(vilaoKey && vilaoModel)
    const apiKey = useVilao ? vilaoKey : this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = useVilao ? vilaoModel : this.options.visionModel || process.env.OPENROUTER_VISION_MODEL

    if (!apiKey) {
      return [this.createFallbackTarget(defaultCategory, false, language)]
    }

    if (!model) {
      console.warn('[Vision AI] OPENROUTER_VISION_MODEL chưa được cấu hình trong file .env. Bỏ qua bước tự động nhận diện.')
      return [this.createFallbackTarget(defaultCategory, false, language)]
    }

    const systemPrompt = `You are a fashion catalog inspector. You find every distinct clothing item, pair of shoes and fashion accessory in a photo, locate it, and write a visual description precise enough for an image model to redraw that exact item as a product photo.

ALLOWED CATEGORIES (use ONLY these 6 values):
- "tops": shirts, t-shirts, polos, tank tops, blouses, sweaters, hoodies, turtlenecks.
- "outerwear": a layer worn over a top: jackets, coats, blazers, cardigans, vests/gilets, zip hoodies worn open.
- "bottoms": pants, jeans, trousers, shorts, skirts, leggings, hakama.
- "onepiece": ONE garment covering torso and legs: dresses, gowns, jumpsuits, rompers, overalls, kimono, yukata, hanfu, áo dài, qipao, hanbok, robes. A separate bottom worn with it (hakama, trousers under an áo dài) is its own "bottoms" item. A matching two-piece set (top + skirt in the same fabric) is TWO items.
- "shoes": footwear of any kind (sneakers, boots, sandals, heels, loafers, slippers).
- "accessories": bags, backpacks, hats and caps, belts, scarves, ties, gloves, watches, sunglasses and glasses, necklaces, earrings, bracelets, rings, hair accessories.

WHAT TO DETECT:
1. A single product photo or flat lay of one item: return only that item.
2. A person or mannequin wearing an outfit: return each worn piece that is clearly visible: top, outerwear, bottom or one-piece, shoes, and accessories that are worn or held.
   - Inner top under outerwear: include it only when a recognisable part of it shows (e.g. the front panel of an open jacket). Skip a thin sliver under a closed jacket.
   - Skip socks and underwear on a worn outfit, phones, phone cases, and loose parts such as buttons.
3. A flat lay, wardrobe, closet, rack, shelf or pile: return each distinct item, most clearly visible first. Skip items mostly hidden behind others, folded so tightly the design cannot be seen, or too small to recognise. Hangers, boxes and furniture are not items.
4. Only real fashion for people (worn, on a mannequin or hanger, or laid out as a product). Ignore clothes on toys, dolls and pets; prints on bedding, curtains, cushions, rugs, posters or screens; furniture and household objects. If there is no such item, return {"items": []}.
5. Return at most ${limit} items, most prominent first. Return fewer when the photo has fewer; never invent or repeat items to reach the limit.

ONE ENTRY PER PHYSICAL ITEM:
- Never list the same item twice under different names, and never split one item into parts (sleeves, collar, a lining, left/right halves).
- Items that come as a pair (shoes, sandals, boots, socks, earrings, gloves) are ONE entry with "pair": true. Several identical copies of one design (two identical rings) are ONE entry.
- Different items of the same category ARE separate entries (an open shirt over a t-shirt; a tote bag and a clutch).

FIELDS FOR EACH ITEM:
- "category": one of the 6 values above.
- "name_vi": short Vietnamese product name (e.g. "Áo khoác kẻ caro", "Chân váy xếp ly đen", "Túi xách da nâu", "Giày loafer nâu").
- "name_en": the same item as a short English product name in sentence case (e.g. "Plaid wool jacket", "Black pleated skirt", "Brown leather handbag", "Brown loafers").
- "description": one English sentence of 25-60 words describing ONLY the item itself, as a product listing would, in this order: item type; exact colours with shade (main colour first, then trims, lining, contrast stitching); pattern or print and where it sits; any visible text, logo or graphic with its position (quote short readable text exactly, e.g. 'white "NYC" print across the chest'); fabric and texture; cut and silhouette; neckline or collar; sleeve length; length (e.g. cropped, hip-length, knee-length, ankle-length); closures, pockets, hems, straps, soles and hardware. Do not mention the person, body, pose, background, other items or how it is worn, and do not guess hidden parts.
- "box_2d": [ymin, xmin, ymax, xmax] on a 0-1000 scale, tight around the whole visible item and nothing else. For a pair whose two pieces are close together (shoes, socks, gloves, a flat lay of earrings) the box encloses both pieces; for earrings worn on a person, box the most visible one.
- "pair": true for pair items, otherwise false.

Return strictly one JSON object and nothing else:
{
  "items": [
    {
      "category": "tops" | "outerwear" | "bottoms" | "onepiece" | "shoes" | "accessories",
      "name_vi": "…",
      "name_en": "…",
      "description": "…",
      "box_2d": [ymin, xmin, ymax, xmax],
      "pair": false
    }
  ]
}`

    const userPrompt = `Find and locate up to ${limit} distinct clothing items, shoe pairs and fashion accessories in this photo, most prominent first, following the rules. The user opened the "${defaultCategory}" section; use that only to decide which item to list first when several are equally prominent, never to change an item's category or to add an item that is not there. If there is no real clothing or accessory for people, return {"items": []}.`

    await this.options.spendingCeiling?.()

    try {
      const res = await this.fetchImpl(useVilao ? VILAO_CHAT_API_URL : OPENROUTER_CHAT_API_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(useVilao ? {} : { 'HTTP-Referer': 'https://fitting-room.local', 'X-Title': 'Fitting Room Garment Extractor' }),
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
        signal: AbortSignal.timeout(120_000),
      })

      if (!res.ok) {
        const detail = await readErrorDetail(res)
        if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError('Vision', res.status, detail)
        console.warn(`[Vision AI] HTTP ${res.status} from ${model}: ${detail}. Falling back to single target.`)
        return [this.createFallbackTarget(defaultCategory, true, language)]
      }

      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string }; finish_reason?: string }>
      }
      const rawContent = json.choices?.[0]?.message?.content
      if (!rawContent) {
        console.warn(`[Vision AI] ${model} returned no content (finish_reason=${json.choices?.[0]?.finish_reason ?? 'unknown'}). Falling back to single target.`)
        return [this.createFallbackTarget(defaultCategory, true, language)]
      }

      let cleanJson = rawContent.trim()
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()
      }

      const parsed = JSON.parse(cleanJson) as
        | { items?: Array<{ category?: string; name?: string; name_vi?: string; name_en?: string; description?: string; box_2d?: unknown; box?: unknown; pair?: unknown; attributes?: unknown }> }
        | Array<{ category?: string; name?: string; name_vi?: string; name_en?: string; description?: string; box_2d?: unknown; box?: unknown; pair?: unknown; attributes?: unknown }>
      const rawList = Array.isArray(parsed) ? parsed : parsed.items || []

      const validTargets: GarmentTarget[] = []

      for (const raw of rawList) {
        if (validTargets.length >= limit) break
        const cat = normalizeGarmentCategory(raw.category)
        if (!cat) {
          console.warn(`[Vision AI] Skipped item with unknown category "${raw.category ?? ''}"`)
          continue
        }

        // Không có cả tên lẫn mô tả: model không chắc đó là món đồ thật (vd. áo của thú bông), bỏ qua.
        if (!raw.name?.trim() && !raw.name_vi?.trim() && !raw.name_en?.trim() && !raw.description?.trim()) {
          console.warn(`[Vision AI] Skipped "${cat}" item without name or description`)
          continue
        }
        const names = parseGarmentNames({ vi: raw.name_vi ?? '', en: raw.name_en ?? '' }) ?? undefined
        const name = (names?.[language] || raw.name_vi || raw.name_en || raw.name || defaultName(cat, language)).trim()
        const description = (raw.description || DEFAULT_CATEGORY_DESCRIPTIONS[cat] || 'clothing item').trim()
        const box_2d = parseBox2d(raw.box_2d ?? raw.box)

        const candidate: GarmentTarget = {
          category: cat,
          name,
          ...(names ? { names } : {}),
          description,
          box_2d,
          ...(raw.pair === true ? { pair: true } : {}),
        }
        // Món trùng (hoặc chiếc còn lại của một đôi) không chiếm suất trong số món người dùng chọn.
        if (dedupeTargets([...validTargets, candidate]).length === validTargets.length) continue
        validTargets.push(candidate)
      }

      if (validTargets.length === 0) {
        // Model đã xem ảnh và không thấy món nào: trả rỗng để nơi gọi báo "không nhận ra", không bịa món.
        console.warn(`[Vision AI] No usable items in response (${rawList.length} raw).`)
        return []
      }

      const primaryIdx = validTargets.findIndex((t) => t.category === defaultCategory)
      if (primaryIdx > 0) {
        const [primary] = validTargets.splice(primaryIdx, 1)
        validTargets.unshift(primary!)
      }

      return validTargets
    } catch (error) {
      if (error instanceof ImageProviderError) throw error
      console.warn(`[AI Extract] Vision detection failed (${error instanceof Error ? `${error.name}: ${error.message}` : 'unknown'}); using default category`)
      return [this.createFallbackTarget(defaultCategory, true, language)]
    }
  }

  private createFallbackTarget(category: GarmentCategory, visionFailed = false, language: NameLanguage = 'vi'): GarmentTarget {
    return {
      category,
      isFallback: true,
      ...(visionFailed ? { visionFailed: true } : {}),
      name: defaultName(category, language),
      names: defaultNames(category),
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

    // Prompt riêng về trang sức để model vẽ không sinh lại áo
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
    /** Luồng "Thêm 1 món" (true) hay tách món từ ảnh outfit (false): mỗi luồng chọn model Vilao riêng. */
    single = false,
  ): Promise<ExtractedGarment> {
    // Đặt VILAO_API_KEY + model Vilao của luồng này thì vẽ ảnh sản phẩm qua Vilao; không thì FLUX trên OpenRouter.
    const vilaoKey = this.options.vilaoApiKey || process.env.VILAO_API_KEY
    const vilaoModel = single
      ? this.options.vilaoSingleItemImageModel || process.env.VILAO_SINGLE_ITEM_IMAGE_MODEL
      : this.options.vilaoOutfitItemImageModel || process.env.VILAO_OUTFIT_ITEM_IMAGE_MODEL
    const useVilao = Boolean(vilaoKey && vilaoModel)
    const apiKey = useVilao ? vilaoKey : this.options.openrouterApiKey || process.env.OPENROUTER_API_KEY
    const model = useVilao ? vilaoModel : this.options.fluxModel || process.env.OPENROUTER_IMAGE_MODEL
    const provider = useVilao ? 'Vilao' : 'OpenRouter FLUX'

    if (!apiKey) {
      throw new Error('OPENROUTER_API_KEY is not configured in .env.')
    }

    if (!model) {
      throw new Error('OPENROUTER_IMAGE_MODEL is not configured in .env. Vui lòng cấu hình OPENROUTER_IMAGE_MODEL trong file .env.')
    }

    let referenceBuffer = imageBuffer
    let referenceMimeType = mimeType

    // Cắt riêng vùng của món để model vẽ không lẫn các món khác trong ảnh
    if (!textOnly && item.box_2d) {
      try {
        referenceBuffer = await cropGarmentBox(imageBuffer, item.box_2d)
        referenceMimeType = 'image/png'
      } catch {
        console.warn('[AI Extract] Crop failed; using validated source image')
      }
    }

    const fluxPrompt = buildFlatlayPrompt(item, textOnly)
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

    // Vilao dùng API ảnh kiểu OpenAI: có ảnh tham chiếu thì /images/edits (multipart), vẽ từ mô tả thì
    // /images/generations (JSON).
    const sendVilao = (size: string) => {
      if (textOnly) {
        return this.fetchImpl(VILAO_IMAGE_GENERATION_URL, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, prompt: fluxPrompt, n: 1, size }),
          signal: AbortSignal.timeout(120_000),
        })
      }
      const form = new FormData()
      form.append('model', model)
      form.append('prompt', fluxPrompt)
      form.append('n', '1')
      form.append('size', size)
      const extension = referenceMimeType.split('/')[1] || 'png'
      form.append('image', new Blob([new Uint8Array(referenceBuffer)], { type: referenceMimeType }), `garment.${extension}`)
      return this.fetchImpl(VILAO_IMAGE_EDIT_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(120_000),
      })
    }

    await this.options.spendingCeiling?.()

    // Lỗi tạm thời (429, 5xx, quá giờ, rớt mạng) thử lại một lần; lỗi 4xx khác (vd. 403 bị
    // kiểm duyệt chặn) thử lại cũng vô ích nên dừng ngay.
    let res: Response | null = null
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        res = useVilao ? await sendWithVilaoSize(vilaoSizes(model, '1:1'), sendVilao) : await this.fetchImpl(OPENROUTER_IMAGE_API_URL, {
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
          console.warn(`[AI Extract] ${provider} request failed (${error instanceof Error ? error.name : 'error'}); retrying once`)
          await this.retryDelay()
          continue
        }
        throw error
      }
      if (res.ok) break
      const retryable = res.status === 429 || res.status === 408 || res.status >= 500
      const detail = await readErrorDetail(res)
      if (retryable && attempt < 2) {
        console.warn(`[AI Extract] ${provider} HTTP ${res.status}; retrying once. ${detail}`)
        await this.retryDelay()
        continue
      }
      if (res.status === 402 || QUOTA_ERROR_PATTERN.test(detail)) throw quotaError(provider, res.status, detail)
      // OpenRouter trả 403 khi bộ lọc kiểm duyệt gắn cờ ảnh/prompt đầu vào. Vilao trả 403 cả khi key chưa
      // thêm model này (không phải kiểm duyệt), nên với Vilao chỉ dựa vào nội dung lỗi.
      const moderated = (!useVilao && res.status === 403) || /moderat|flagged|safety|content policy/i.test(detail)
      throw new FluxRequestError(`${provider} returned HTTP ${res.status}${detail ? `: ${detail}` : ''}`, res.status, retryable, moderated)
    }

    if (!res || !res.ok) {
      throw new Error(`${provider} returned HTTP ${res?.status ?? 'unknown'}`)
    }

    const rawBody = await res.text()
    let data: { data?: Array<{ b64_json?: string; b64Json?: string }>; usage?: { cost?: number }; error?: { message?: string } }
    try {
      data = JSON.parse(rawBody) as typeof data
    } catch {
      throw new Error(`${provider} returned non-JSON response (HTTP ${res.status}).`)
    }

    if (data.usage?.cost !== undefined) {
      console.info(`[AI Extract] ${provider} garment item cost=$${data.usage.cost.toFixed(6)}`)
    }

    if (data.error?.message) {
      throw new Error(`${provider} error: ${data.error.message}`)
    }

    const firstItem = data.data?.[0] as { b64_json?: string; b64Json?: string; url?: string } | undefined
    const b64 = firstItem?.b64_json || firstItem?.b64Json
    let outputBuffer: Buffer | null = null

    if (b64 && b64.length <= MAX_GENERATED_BASE64_CHARS) {
      outputBuffer = Buffer.from(b64, 'base64')
    } else if (firstItem?.url && typeof firstItem.url === 'string') {
      try {
        const imgRes = await this.fetchImpl(firstItem.url, { signal: AbortSignal.timeout(30_000) })
        if (imgRes.ok) {
          outputBuffer = await readBodyCapped(imgRes, MAX_GENERATED_IMAGE_BYTES)
        }
      } catch (err) {
        console.warn(`[AI Extract] Failed to download image from ${provider} URL: ${String(err)}`)
      }
    }

    if (!outputBuffer || outputBuffer.length === 0 || outputBuffer.length > MAX_GENERATED_IMAGE_BYTES) {
      throw new Error(`${provider} returned empty or invalid image payload.`)
    }

    // Model có thể trả PNG/WebP/JPEG/AVIF: chuẩn hoá về WebP (giữ nền trong suốt), nhỏ hơn PNG nhiều lần
    // nên lưu, tải về và hiện nhanh hơn.
    let storedBuffer: Buffer
    try {
      const meta = await sharp(outputBuffer).metadata()
      if (!meta.width || !meta.height || meta.width < 4 || meta.height < 4) {
        throw new Error(`Image dimensions too small: ${meta.width}x${meta.height}`)
      }
      storedBuffer = await sharp(outputBuffer).webp({ quality: 90, alphaQuality: 95, effort: 4 }).toBuffer()
      console.info(`[AI Extract] ${provider} image OK format=${meta.format} size=${outputBuffer.length} -> webp ${storedBuffer.length}`)
    } catch (sharpErr) {
      throw new Error(`${provider} returned an image Sharp cannot decode: ${sharpErr instanceof Error ? sharpErr.message : String(sharpErr)}`)
    }

    const key = await this.images.save(storedBuffer, 'image/webp')

    return {
      id: randomUUID(),
      category: item.category,
      name: item.name,
      ...(item.names ? { names: item.names } : {}),
      description: item.description,
      studioImageUrl: this.images.publicUrl(key),
      isAiGenerated: true,
      // Tách đồ chỉ thêm món vào tủ: thuộc tính mặc định theo loại, AI chấm sau (GarmentAttributeAnalyzer)
      // khi người dùng đã cho phép phân tích tủ đồ.
      attributes: sanitizeGarmentAttributes(null, item.category, 'inferred'),
    }
  }

  private async generateMockExtraction(
    imageBuffer: Buffer,
    mimeType: string,
    defaultCategory: GarmentCategory,
    language: NameLanguage = 'vi',
  ): Promise<ExtractedGarment[]> {
    // Cùng độ trễ giả lập với ảnh thử đồ giả, để thử được đóng cửa sổ/tải lại trang giữa lúc đang tách.
    const delay = Number(process.env.MOCK_DELAY_MS ?? 0)
    if (delay > 0) await new Promise((resolve) => setTimeout(resolve, delay))
    const key = await this.images.save(imageBuffer, mimeType)
    const url = this.images.publicUrl(key)

    return [
      {
        id: randomUUID(),
        category: defaultCategory,
        name: `${defaultName(defaultCategory, language)} Studio`,
        names: { vi: `${defaultName(defaultCategory, 'vi')} Studio`, en: `${defaultName(defaultCategory, 'en')} Studio` },
        description: `Mock studio product for ${defaultCategory}`,
        studioImageUrl: url,
        isAiGenerated: true,
        attributes: sanitizeGarmentAttributes(null, defaultCategory, 'inferred'),
      },
    ]
  }
}
