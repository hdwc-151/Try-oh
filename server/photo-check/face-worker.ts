import { readFile } from 'node:fs/promises'
import { parentPort, workerData } from 'node:worker_threads'

// Luồng riêng để không chặn API; tắt luồng là trả lại toàn bộ RAM của WASM.
// File này không import file .ts nào khác: khi chạy dev, Node nạp thẳng nó.

type Tensor = { data: Float32Array }
type Session = { inputNames: string[]; run(feeds: Record<string, unknown>): Promise<Record<string, Tensor>> }
type Face = { score: number; x: number; y: number; width: number; height: number }

const MODULE_NAME: string = 'onnxruntime-web'
const { modelPath, side } = workerData as { modelPath: string; side: number }
const MIN_SCORE = 0.5

const loading = (async () => {
  const ort = await import(MODULE_NAME)
  ort.env.wasm.numThreads = 1
  const session: Session = await ort.InferenceSession.create(await readFile(modelPath), { executionProviders: ['wasm'] })
  return { ort, session }
})()
loading.catch(() => undefined)

const clamp = (value: number) => Math.min(1, Math.max(0, value))

const overlap = (a: Face, b: Face) => {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  if (width <= 0 || height <= 0) return 0
  return (width * height) / (a.width * a.height + b.width * b.height - width * height)
}

async function detect(pixels: Uint8Array) {
  const { ort, session } = await loading
  // YuNet nhận ảnh BGR, giá trị 0–255, tách từng kênh.
  const plane = side * side
  const input = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i += 1) {
    input[i] = pixels[i * 3 + 2]!
    input[plane + i] = pixels[i * 3 + 1]!
    input[2 * plane + i] = pixels[i * 3]!
  }
  const output = await session.run({ [session.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, side, side]) })
  const candidates: Face[] = []
  for (const stride of [8, 16, 32]) {
    const classes = output[`cls_${stride}`]!.data
    const objects = output[`obj_${stride}`]!.data
    const boxes = output[`bbox_${stride}`]!.data
    const columns = side / stride
    for (let i = 0; i < columns * columns; i += 1) {
      const score = Math.sqrt(clamp(classes[i]!) * clamp(objects[i]!))
      if (!(score >= MIN_SCORE)) continue
      const width = Math.exp(boxes[i * 4 + 2]!) * stride
      const height = Math.exp(boxes[i * 4 + 3]!) * stride
      candidates.push({
        score, width, height,
        x: (i % columns + boxes[i * 4]!) * stride - width / 2,
        y: (Math.floor(i / columns) + boxes[i * 4 + 1]!) * stride - height / 2,
      })
    }
  }
  const faces: Face[] = []
  for (const face of candidates.sort((a, b) => b.score - a.score)) {
    if (!faces.some((kept) => overlap(kept, face) > 0.3)) faces.push(face)
  }
  return faces.map((face) => ({ score: face.score, width: face.width / side, height: face.height / side }))
}

parentPort?.on('message', ({ id, pixels }: { id: number; pixels: Uint8Array }) => {
  detect(pixels)
    .then((faces) => parentPort?.postMessage({ id, faces }))
    .catch((error: unknown) => parentPort?.postMessage({ id, error: error instanceof Error ? error.message : String(error) }))
})
