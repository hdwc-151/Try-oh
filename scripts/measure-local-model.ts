/**
 * Đo model điền thuộc tính chạy trên máy chủ (MobileCLIP-S0): RAM khi nạp, thời gian mỗi ảnh, nhãn dự đoán.
 *
 * Cần mạng tới huggingface.co (tải model lần đầu, ~60–200 MB vào ~/.cache) và gói đo tạm:
 *   npm install --no-save @huggingface/transformers
 * Chạy (ảnh món đồ, nên là ảnh đã tách nền; loại đồ ghi trước dấu ':'):
 *   npx tsx scripts/measure-local-model.ts tops:./a.png shoes:./b.webp bottoms:./c.jpg
 * Không truyền ảnh thì đo trên một ảnh tổng hợp (chỉ để đo RAM và thời gian).
 * Thêm --write-labels để ghi vector nhãn ra server/garments/local-attribute-labels.json (máy chủ khỏi nạp
 * model văn bản). Biến môi trường: LOCAL_ATTRIBUTE_MODEL_VISION_DTYPE (fp32 | fp16 | q8, mặc định fp16),
 * LOCAL_ATTRIBUTE_MODEL_TEXT_DTYPE (mặc định q8), LOCAL_ATTRIBUTE_MODEL_ID.
 * Mô phỏng máy chủ Render: MALLOC_ARENA_MAX=2 node --max-old-space-size=256 ...
 */
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { GARMENT_CATEGORIES, type GarmentCategory } from '../server/garments/garment.js'
import { LocalAttributeModel, LOCAL_MODEL_ID } from '../server/garments/local-attribute-model.js'

const mb = (bytes: number) => `${Math.round(bytes / 1048576)} MB`
let peak = 0
const sample = () => {
  const rss = process.memoryUsage().rss
  peak = Math.max(peak, rss)
  return rss
}
const sampler = setInterval(sample, 50)

const writeLabels = process.argv.includes('--write-labels')
const inputs: Array<{ category: GarmentCategory; label: string; buffer: Promise<Buffer> }> = process.argv.slice(2).filter((arg) => !arg.startsWith('--')).map((arg) => {
  const [category, ...rest] = arg.split(':')
  const path = rest.join(':')
  if (!(GARMENT_CATEGORIES as readonly string[]).includes(category!) || !path) throw new Error(`Bad argument "${arg}": use <category>:<path>`)
  return { category: category as GarmentCategory, label: path, buffer: readFile(path) }
})
if (!inputs.length) {
  inputs.push({
    category: 'tops',
    label: 'synthetic',
    buffer: sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 40, g: 60, b: 120, alpha: 1 } } }).png().toBuffer(),
  })
}

process.env.LOCAL_ATTRIBUTE_MODEL_MAX_RSS_MB ??= '2048'
const model = new LocalAttributeModel(null as never, null as never, () => true, { enabled: true, log: (text) => console.log(text) })

const baseline = sample()
console.log(`Model: ${LOCAL_MODEL_ID}`)
console.log(`RSS before load: ${mb(baseline)}`)

const timings: number[] = []
for (const [index, input] of inputs.entries()) {
  const buffer = await input.buffer
  const started = performance.now()
  const result = await model.score(buffer, input.category)
  const elapsed = performance.now() - started
  if (!result) {
    console.error('Model could not be loaded (package missing, download blocked, or memory limit). See logs above.')
    process.exit(1)
  }
  if (index === 0) console.log(`First image (includes load + label encoding): ${Math.round(elapsed)} ms, RSS ${mb(sample())}`)
  else timings.push(elapsed)
  const scores = result.scores.map((score) => `${score.field}=${score.value} (${score.probability.toFixed(2)})`).join(', ')
  console.log(`  ${input.category} ${input.label}: ${scores}`)
}

// Đo thời gian ổn định: chạy lại ảnh đầu thêm vài lần.
const first = await inputs[0]!.buffer
for (let i = 0; i < 5; i++) {
  const started = performance.now()
  await model.score(first, inputs[0]!.category)
  timings.push(performance.now() - started)
}
timings.sort((a, b) => a - b)
console.log(`Per image (warm): median ${Math.round(timings[Math.floor(timings.length / 2)]!)} ms, max ${Math.round(timings.at(-1)!)} ms`)
console.log(`RSS after load: ${mb(sample())}, peak ${mb(peak)} (+${mb(peak - baseline)} over baseline)`)
if (writeLabels) console.log(await model.writeLabelFile() ? 'Wrote server/garments/local-attribute-labels.json' : 'Labels not written')
await model.unload()
global.gc?.()
await new Promise((resolve) => setTimeout(resolve, 500))
console.log(`RSS after unload: ${mb(sample())}`)
clearInterval(sampler)
