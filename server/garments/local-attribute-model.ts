import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import sharp from 'sharp'
import type { GarmentCategory, GarmentRecord } from './garment.js'
import type { GarmentRepository } from './garment-repository.js'
import { CURRENT_ATTRIBUTES_VERSION, defaultAttributesFor, type GarmentAttributes, type GarmentFit, type GarmentMaterial, type GarmentSubType } from './garment-attributes.js'
import type { ImageStorage } from '../storage/image-storage.js'

/**
 * Điền thuộc tính còn thiếu (kiểu món, độ ôm, chất liệu) bằng model mở chạy ngay trên máy chủ
 * (MobileCLIP-S0, phân loại zero-shot), không gọi AI trả phí và không gửi ảnh ra ngoài.
 *
 * Giữ nhẹ cho máy chủ 512 MB:
 * - Chỉ bật khi LOCAL_ATTRIBUTE_MODEL=1 (mặc định tắt) và gói `@huggingface/transformers` đã cài.
 * - Nạp lười ở lần đầu cần, chạy nền từng món một (không nằm trên đường request), giải phóng khi rảnh.
 * - Không nạp nếu bộ nhớ tiến trình đã cao (LOCAL_ATTRIBUTE_MODEL_MAX_RSS_MB, mặc định 300).
 * - Nhãn văn bản chỉ mã hoá một lần, giữ lại vector (vài chục KB), rồi bỏ model văn bản.
 * - Người dùng đã từ chối phân tích tủ đồ thì không chạy.
 */

const MODULE_NAME: string = '@huggingface/transformers'
export const LOCAL_MODEL_ID = process.env.LOCAL_ATTRIBUTE_MODEL_ID || 'Xenova/mobileclip_s0'
const IMAGE_SIDE = 256
const IDLE_UNLOAD_MS = 5 * 60_000
const MAX_QUEUE = 200
/** Ngưỡng tin cậy (xác suất softmax) để chấp nhận nhãn; thấp hơn thì để trống như cũ. */
/** Độ ôm đo kém nhất (5/8 trong lần đo thử) nên đòi độ tin cậy cao hơn hẳn. */
export const THRESHOLDS = { subType: 0.35, fit: 0.7, material: 0.4 } as const

export const localModelEnabled = () => ['1', 'true'].includes((process.env.LOCAL_ATTRIBUTE_MODEL ?? '').toLowerCase())
/**
 * Chỉ nạp model khi tiến trình đang dưới ngưỡng này: model cộng thêm ~160–185 MB lúc cao điểm, máy chủ
 * 512 MB cần chừa chỗ cho sharp. Đang chạy mà vượt ngưỡng chạy (mặc định ngưỡng nạp + 200 MB) thì giải
 * phóng model và hoãn việc còn lại.
 */
const maxRssBytes = () => (Number(process.env.LOCAL_ATTRIBUTE_MODEL_MAX_RSS_MB) || 250) * 1024 * 1024
const runRssBytes = () => maxRssBytes() + 200 * 1024 * 1024
/** Vector nhãn tính sẵn (scripts/measure-local-model.ts --write-labels): có thì máy chủ không cần model văn bản. */
// Đọc theo thư mục gốc dự án (bản build trong dist-server không chép file JSON này).
const LABELS_FILE = resolve(process.cwd(), 'server/garments/local-attribute-labels.json')

type Label<T extends string> = { value: T; prompt: string }

const SUBTYPE_LABELS: Record<GarmentCategory, Array<Label<GarmentSubType>>> = {
  tops: [
    { value: 'shirt', prompt: 'a button-up shirt' },
    { value: 'polo', prompt: 'a polo shirt' },
    { value: 't_shirt', prompt: 'a t-shirt' },
    { value: 'tank_top', prompt: 'a sleeveless tank top' },
    { value: 'sweater', prompt: 'a knitted sweater' },
    { value: 'hoodie', prompt: 'a hoodie' },
    { value: 'turtleneck', prompt: 'a turtleneck top' },
    { value: 'bodysuit', prompt: 'a bodysuit' },
  ],
  outerwear: [
    { value: 'blazer', prompt: 'a blazer' },
    { value: 'suit_jacket', prompt: 'a formal suit jacket' },
    { value: 'puffer', prompt: 'a puffer jacket' },
    { value: 'leather_jacket', prompt: 'a leather jacket' },
    { value: 'coat', prompt: 'a long wool coat' },
    { value: 'trench', prompt: 'a trench coat' },
    { value: 'windbreaker', prompt: 'a windbreaker jacket' },
    { value: 'cardigan', prompt: 'a cardigan' },
    { value: 'denim_jacket', prompt: 'a denim jacket' },
    { value: 'hoodie', prompt: 'a zip-up hoodie' },
  ],
  bottoms: [
    { value: 'jeans', prompt: 'a pair of jeans' },
    { value: 'trousers', prompt: 'a pair of dress trousers' },
    { value: 'shorts', prompt: 'a pair of casual shorts' },
    { value: 'sport_shorts', prompt: 'a pair of athletic shorts' },
    { value: 'skirt', prompt: 'a skirt' },
    { value: 'joggers', prompt: 'a pair of jogger pants' },
    { value: 'leggings', prompt: 'a pair of leggings' },
  ],
  onepiece: [
    { value: 'dress', prompt: 'a dress' },
    { value: 'jumpsuit', prompt: 'a jumpsuit' },
    { value: 'romper', prompt: 'a short romper' },
    { value: 'ao_dai', prompt: 'a Vietnamese ao dai' },
    { value: 'slip_dress', prompt: 'a satin slip dress' },
    { value: 'overalls', prompt: 'a pair of overalls' },
    { value: 'kimono', prompt: 'a kimono' },
    { value: 'swimsuit', prompt: 'a swimsuit' },
  ],
  shoes: [
    { value: 'sneakers', prompt: 'a pair of sneakers' },
    { value: 'running_shoes', prompt: 'a pair of running shoes' },
    { value: 'loafers', prompt: 'a pair of loafers' },
    { value: 'oxfords', prompt: 'a pair of oxford dress shoes' },
    { value: 'heels', prompt: 'a pair of high heels' },
    { value: 'boots', prompt: 'a pair of boots' },
    { value: 'sandals', prompt: 'a pair of sandals' },
    { value: 'flip_flops', prompt: 'a pair of flip flops' },
    { value: 'slippers', prompt: 'a pair of slippers' },
    { value: 'canvas_shoes', prompt: 'a pair of canvas shoes' },
  ],
  accessories: [
    { value: 'belt', prompt: 'a belt' },
    { value: 'tie', prompt: 'a necktie' },
    { value: 'socks', prompt: 'a pair of socks' },
    { value: 'bag', prompt: 'a handbag' },
    { value: 'backpack', prompt: 'a backpack' },
    { value: 'hat', prompt: 'a hat' },
    { value: 'scarf', prompt: 'a scarf' },
    { value: 'watch', prompt: 'a wristwatch' },
    { value: 'jewelry', prompt: 'a piece of jewelry' },
    { value: 'sunglasses', prompt: 'a pair of sunglasses' },
  ],
}

const FIT_LABELS: Array<Label<GarmentFit>> = [
  { value: 'tight', prompt: 'tight, slim-fitting clothing' },
  { value: 'regular', prompt: 'regular-fit clothing' },
  { value: 'loose', prompt: 'loose, oversized, baggy clothing' },
]

const MATERIAL_LABELS: Array<Label<GarmentMaterial>> = [
  { value: 'linen', prompt: 'clothing made of linen' },
  { value: 'cotton', prompt: 'clothing made of cotton' },
  { value: 'denim', prompt: 'clothing made of denim' },
  { value: 'wool', prompt: 'clothing made of wool' },
  { value: 'leather', prompt: 'an item made of leather' },
  { value: 'silk', prompt: 'clothing made of shiny silk' },
  { value: 'synthetic', prompt: 'clothing made of polyester' },
  { value: 'knit', prompt: 'knitted clothing' },
  { value: 'fleece', prompt: 'clothing made of fleece' },
]

const FIT_CATEGORIES: readonly GarmentCategory[] = ['tops', 'outerwear', 'bottoms', 'onepiece']
const MATERIAL_CATEGORIES: readonly GarmentCategory[] = ['tops', 'outerwear', 'bottoms', 'onepiece', 'shoes']

/** Các nhóm nhãn cần cho một loại đồ: [trường, nhãn]. */
const labelGroups = (category: GarmentCategory) => [
  ['subType', SUBTYPE_LABELS[category]] as const,
  ...(FIT_CATEGORIES.includes(category) ? [['fit', FIT_LABELS] as const] : []),
  ...(MATERIAL_CATEGORIES.includes(category) ? [['material', MATERIAL_LABELS] as const] : []),
]

export type LocalPrediction = { subType?: GarmentSubType; fit?: GarmentFit; material?: GarmentMaterial }
type Scored = { field: 'subType' | 'fit' | 'material'; value: string; probability: number }

const promptOf = (text: string) => `a photo of ${text}`

const softmax = (values: number[]) => {
  const max = Math.max(...values)
  const exps = values.map((value) => Math.exp(value - max))
  const sum = exps.reduce((a, b) => a + b, 0)
  return exps.map((value) => value / sum)
}
const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += a[i]! * (b[i] ?? 0)
  return sum
}
const normalize = (vector: ArrayLike<number>) => {
  const length = Math.sqrt(dot(vector, vector)) || 1
  return Array.from(vector, (value) => value / length)
}

/** Chọn nhãn có xác suất cao nhất của mỗi nhóm nếu vượt ngưỡng. Tách riêng để test không cần model. */
export function pickLabels(imageEmbedding: number[], category: GarmentCategory, labelEmbeddings: Map<string, number[]>): { prediction: LocalPrediction; scores: Scored[] } {
  const prediction: LocalPrediction = {}
  const scores: Scored[] = []
  for (const [field, labels] of labelGroups(category)) {
    const logits = labels.map((label) => 100 * dot(imageEmbedding, labelEmbeddings.get(promptOf(label.prompt)) ?? []))
    const probabilities = softmax(logits)
    const best = probabilities.indexOf(Math.max(...probabilities))
    scores.push({ field, value: labels[best]!.value, probability: probabilities[best]! })
    if (probabilities[best]! >= THRESHOLDS[field]) (prediction as Record<string, string>)[field] = labels[best]!.value
  }
  return { prediction, scores }
}

/** Gộp kết quả model chỉ vào các trường đang trống; không đổi nguồn, không đụng trường người dùng tự chỉnh. */
export function mergeLocalPrediction(previous: GarmentAttributes | null, category: string, prediction: LocalPrediction): GarmentAttributes | null {
  const base = previous ?? defaultAttributesFor(category)
  const merged: GarmentAttributes = { ...base }
  let changed = !previous
  for (const field of ['subType', 'fit', 'material'] as const) {
    if (merged[field] === undefined && prediction[field] !== undefined) {
      ;(merged as Record<string, unknown>)[field] = prediction[field]
      changed = true
    }
  }
  return changed ? merged : null
}

/**
 * Món cần model điền: chưa có thuộc tính, hoặc còn thiếu ít nhất một trường mà model này chưa xem.
 * Món AI đã chấm theo phiên bản hiện tại thì để nguyên; món AI chấm theo phiên bản 1 (trước khi có
 * kiểu món/độ ôm/chất liệu) thì được điền phần còn thiếu.
 */
export const needsLocalAttributes = (record: Pick<GarmentRecord, 'attributes' | 'category'>) => {
  const attributes = record.attributes
  if (!attributes) return true
  if (attributes.localChecked === LOCAL_MODEL_ID) return false
  if (attributes.source === 'vision' && attributes.version >= CURRENT_ATTRIBUTES_VERSION) return false
  return attributes.subType === undefined
    || (FIT_CATEGORIES.includes(record.category) && attributes.fit === undefined)
    || (MATERIAL_CATEGORIES.includes(record.category) && attributes.material === undefined)
}

// Thư viện là gói tuỳ chọn, có thể không được cài nên không lấy kiểu từ nó.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Loaded = { processor: any; vision: any; RawImage: any }
type TransformersModule = any
/* eslint-enable @typescript-eslint/no-explicit-any */

const allPrompts = () => new Set(Object.values(SUBTYPE_LABELS).flat().concat(FIT_LABELS as never[], MATERIAL_LABELS as never[]).map((label) => promptOf(label.prompt)))

/** Đọc vector nhãn tính sẵn; sai model hoặc thiếu nhãn thì bỏ (tính lại bằng model văn bản). */
async function readLabelFile(): Promise<Map<string, number[]> | null> {
  try {
    const parsed = JSON.parse(await readFile(LABELS_FILE, 'utf8')) as { model?: string; labels?: Record<string, number[]> }
    if (parsed.model !== LOCAL_MODEL_ID || !parsed.labels) return null
    const labels = new Map(Object.entries(parsed.labels))
    return [...allPrompts()].every((prompt) => labels.has(prompt)) ? labels : null
  } catch {
    return null
  }
}

/** Bộ chạy model: nạp lười, hàng đợi nền xử lý từng món một, giải phóng khi rảnh. */
export class LocalAttributeModel {
  private loaded: Loaded | null = null
  private loading: Promise<Loaded | null> | null = null
  private labelEmbeddings: Map<string, number[]> | null = null
  private readonly queue: Array<{ userId: string; garmentId: string }> = []
  private readonly queued = new Set<string>()
  private running = false
  private idleTimer: NodeJS.Timeout | undefined
  private unavailable = false

  constructor(
    private readonly repository: GarmentRepository,
    private readonly images: ImageStorage,
    /** false khi người dùng đã từ chối phân tích tủ đồ. */
    private readonly isAllowed: (userId: string) => boolean | Promise<boolean>,
    private readonly options: { enabled?: boolean; log?: (message: string) => void } = {},
  ) {}

  get enabled() {
    return (this.options.enabled ?? localModelEnabled()) && !this.unavailable
  }

  /**
   * Quét một lần các món cũ của mọi tài khoản (sau khi máy chủ khởi động xong) và đưa vào hàng đợi.
   * Hàng đợi vẫn chạy từng món một với các chặn bộ nhớ như thường; món đã xem được đánh dấu nên lần
   * khởi động sau không nạp model lại cho chúng.
   */
  scheduleStartupBackfill(delayMs = 60_000) {
    if (!this.enabled || !this.repository.listForLocalAttributes) return
    const timer = setTimeout(() => void this.backfillAll().catch((error) => {
      this.log(`Startup backfill failed: ${error instanceof Error ? error.message : 'unknown'}`)
    }), delayMs)
    timer.unref?.()
  }

  /** Đưa mọi món còn thiếu (tối đa bằng hàng đợi) vào hàng đợi; trả số món đã xếp. */
  async backfillAll() {
    if (!this.enabled || !this.repository.listForLocalAttributes) return 0
    const records = (await this.repository.listForLocalAttributes(MAX_QUEUE)).filter(needsLocalAttributes)
    const before = this.queue.length
    for (const record of records) this.enqueue(record.userId, [record])
    const added = this.queue.length - before
    this.log(`Startup backfill: ${added} garment(s) queued`)
    return added
  }

  /** Đưa các món cần điền vào hàng đợi; trả ngay, không chờ model. */
  enqueue(userId: string, records: Array<Pick<GarmentRecord, 'id' | 'attributes' | 'category'>>) {
    if (!this.enabled) return
    for (const record of records) {
      if (!needsLocalAttributes(record) || this.queued.has(record.id) || this.queue.length >= MAX_QUEUE) continue
      this.queued.add(record.id)
      this.queue.push({ userId, garmentId: record.id })
    }
    if (!this.running && this.queue.length) setImmediate(() => void this.drain())
  }

  private log(message: string) {
    ;(this.options.log ?? ((text: string) => console.info(text)))(`[LocalAttr] ${message}`)
  }

  private async drain() {
    if (this.running) return
    this.running = true
    clearTimeout(this.idleTimer)
    try {
      while (this.queue.length && this.enabled) {
        if (process.memoryUsage().rss > runRssBytes()) {
          // Bộ nhớ đang cao (vd. nhiều ảnh đang xử lý): nhả model, để việc còn lại cho lượt sau.
          this.log('Memory high; unloading and deferring remaining jobs')
          await this.unload()
          break
        }
        const job = this.queue.shift()!
        this.queued.delete(job.garmentId)
        try {
          await this.process(job.userId, job.garmentId)
        } catch (error) {
          this.log(`Could not label ${job.garmentId}: ${error instanceof Error ? error.message : 'unknown'}`)
        }
      }
    } finally {
      this.running = false
      this.idleTimer = setTimeout(() => void this.unload(), IDLE_UNLOAD_MS)
      this.idleTimer.unref?.()
    }
  }

  private async process(userId: string, garmentId: string) {
    if (!(await this.isAllowed(userId))) return
    const record = await this.repository.findById(userId, garmentId)
    if (!record || !needsLocalAttributes(record)) return
    const buffer = (await this.images.read(record.frontProcessedKey || record.frontOriginalKey)).buffer
    const prediction = await this.predict(buffer, record.category)
    if (!prediction) return
    // Đọc lại ngay trước khi ghi: lượt chấm AI có thể vừa lưu kết quả đầy đủ hơn.
    const latest = await this.repository.findById(userId, garmentId)
    if (!latest || !needsLocalAttributes(latest)) return
    const merged = mergeLocalPrediction(latest.attributes ?? null, latest.category, prediction)
    const base = merged ?? latest.attributes ?? defaultAttributesFor(latest.category)
    // Luôn đánh dấu đã xem, kể cả khi model không đủ tin cậy để điền trường nào.
    await this.repository.update(userId, garmentId, { attributes: { ...base, localChecked: LOCAL_MODEL_ID } })
    const filled = (['subType', 'fit', 'material'] as const).filter((field) => base[field] !== latest.attributes?.[field])
    this.log(`Checked ${garmentId}: ${filled.length ? filled.map((field) => `${field}=${base[field]}`).join(', ') : 'nothing confident'}; RSS ${Math.round(process.memoryUsage().rss / 1048576)} MB`)
  }

  /** Dự đoán cho một ảnh; null khi model không dùng được (chưa cài, thiếu bộ nhớ). */
  async predict(buffer: Buffer, category: GarmentCategory): Promise<LocalPrediction | null> {
    const result = await this.score(buffer, category)
    return result?.prediction ?? null
  }

  /** Như predict nhưng trả cả xác suất từng nhóm (dùng cho script đo). */
  async score(buffer: Buffer, category: GarmentCategory): Promise<ReturnType<typeof pickLabels> | null> {
    const model = await this.load()
    if (!model || !this.labelEmbeddings) return null
    // Ảnh đã tách nền: đặt lên nền trắng, thu về 256 px trước khi đưa vào model.
    const { data, info } = await sharp(buffer, { limitInputPixels: 24_000_000 })
      .flatten({ background: '#ffffff' })
      .resize(IMAGE_SIDE, IMAGE_SIDE, { fit: 'contain', background: '#ffffff' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    const image = new model.RawImage(new Uint8ClampedArray(data), info.width, info.height, 3)
    const inputs = await model.processor(image)
    const { image_embeds: embeds } = await model.vision(inputs)
    const embedding = normalize(embeds.data as Float32Array)
    embeds.dispose?.()
    return pickLabels(embedding, category, this.labelEmbeddings)
  }

  private async load(): Promise<Loaded | null> {
    if (this.loaded) return this.loaded
    if (this.loading) return this.loading
    this.loading = this.doLoad().finally(() => {
      this.loading = null
    })
    return this.loading
  }

  private async doLoad(): Promise<Loaded | null> {
    if (process.memoryUsage().rss > maxRssBytes()) {
      this.log(`Skip loading: RSS ${Math.round(process.memoryUsage().rss / 1048576)} MB is above the limit`)
      return null
    }
    let lib: TransformersModule
    try {
      lib = await import(MODULE_NAME)
    } catch {
      this.unavailable = true
      this.log(`${MODULE_NAME} is not installed; local attribute model disabled`)
      return null
    }
    // Bản lượng tử hoá q8 của bộ mã hoá ảnh đoán sai hết khi đo thử; fp16 (~23 MB) là nhỏ nhất còn đúng.
    const visionDtype = process.env.LOCAL_ATTRIBUTE_MODEL_VISION_DTYPE || 'fp16'
    const textDtype = process.env.LOCAL_ATTRIBUTE_MODEL_TEXT_DTYPE || 'q8'
    // Một luồng, không giữ vùng nhớ đệm của onnxruntime: chậm hơn chút nhưng ít RAM hơn và nhả được khi giải phóng.
    const sessionOptions = { intraOpNumThreads: 1, interOpNumThreads: 1, enableCpuMemArena: false, enableMemPattern: false }
    if (!this.labelEmbeddings) this.labelEmbeddings = await readLabelFile()
    if (!this.labelEmbeddings) {
      const prompts = [...allPrompts()]
      const tokenizer = await lib.AutoTokenizer.from_pretrained(LOCAL_MODEL_ID)
      const textModel = await lib.CLIPTextModelWithProjection.from_pretrained(LOCAL_MODEL_ID, { dtype: textDtype, session_options: sessionOptions })
      const embeddings = new Map<string, number[]>()
      try {
        // Mã hoá theo lô nhỏ để không giữ nhiều tensor cùng lúc.
        for (let start = 0; start < prompts.length; start += 16) {
          const batch = prompts.slice(start, start + 16)
          const tokens = tokenizer(batch, { padding: 'max_length', truncation: true })
          const { text_embeds: textEmbeds } = await textModel(tokens)
          const size = textEmbeds.dims[1] as number
          const data = textEmbeds.data as Float32Array
          batch.forEach((prompt, index) => embeddings.set(prompt, normalize(data.subarray(index * size, (index + 1) * size))))
          textEmbeds.dispose?.()
        }
      } finally {
        await textModel.dispose?.()
      }
      this.labelEmbeddings = embeddings
    }
    const processor = await lib.AutoProcessor.from_pretrained(LOCAL_MODEL_ID)
    const vision = await lib.CLIPVisionModelWithProjection.from_pretrained(LOCAL_MODEL_ID, { dtype: visionDtype, session_options: sessionOptions })
    this.loaded = { processor, vision, RawImage: lib.RawImage }
    this.log(`Loaded ${LOCAL_MODEL_ID} (vision ${visionDtype}); RSS ${Math.round(process.memoryUsage().rss / 1048576)} MB`)
    return this.loaded
  }

  /** Ghi vector nhãn ra file để máy chủ khỏi nạp model văn bản (dùng trong script đo). */
  async writeLabelFile() {
    if (!this.labelEmbeddings) return false
    const rounded = Object.fromEntries([...this.labelEmbeddings].map(([prompt, vector]) => [prompt, vector.map((value) => Math.round(value * 1e5) / 1e5)]))
    await writeFile(LABELS_FILE, `${JSON.stringify({ model: LOCAL_MODEL_ID, labels: rounded })}\n`)
    return true
  }

  /** Giải phóng model ảnh (vector nhãn vẫn giữ để lần nạp sau khỏi chạy model văn bản). */
  async unload() {
    clearTimeout(this.idleTimer)
    const loaded = this.loaded
    this.loaded = null
    await loaded?.vision.dispose?.()
  }
}
