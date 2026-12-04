import type { ImageProvider } from './image-provider.js'
import type { ImageStorage } from '../storage/image-storage.js'
import { BflImageProvider } from './bfl-image-provider.js'
import { GeminiImageProvider } from './gemini-image-provider.js'
import { MockImageProvider } from './mock-image-provider.js'
import { OpenRouterImageProvider } from './openrouter-image-provider.js'

type ProviderFactoryOptions = {
  port: number
}

export function createImageProvider(
  images: ImageStorage,
  { port }: ProviderFactoryOptions,
): ImageProvider {
  const provider = process.env.IMAGE_PROVIDER ?? 'mock'
  // `||`: APP_BASE_URL rỗng cũng rơi về RENDER_EXTERNAL_URL (giống runtime-config).
  const baseUrl = process.env.APP_BASE_URL?.trim()
    || process.env.RENDER_EXTERNAL_URL?.trim()
    || `http://127.0.0.1:${port}`
  if (provider === 'mock') {
    return new MockImageProvider(Number(process.env.MOCK_DELAY_MS ?? 2000))
  }
  if (provider === 'gemini') {
    return new GeminiImageProvider({
      apiKey: process.env.GEMINI_API_KEY ?? '',
      model: process.env.GEMINI_IMAGE_MODEL ?? 'gemini-3.1-flash-image',
      baseUrl,
      timeoutMs: Number(process.env.GEMINI_TIMEOUT_MS ?? 120_000),
      outputStorage: images,
    })
  }
  if (provider === 'openrouter') {
    const model = process.env.OPENROUTER_IMAGE_MODEL
    if (!model) {
      throw new Error('OPENROUTER_IMAGE_MODEL is not configured in .env. Vui lòng cấu hình OPENROUTER_IMAGE_MODEL trong file .env.')
    }
    return new OpenRouterImageProvider({
      apiKey: process.env.OPENROUTER_API_KEY ?? '',
      model,
      resolution: process.env.OPENROUTER_IMAGE_RESOLUTION ?? '768',
      aspectRatio: process.env.OPENROUTER_IMAGE_ASPECT_RATIO ?? '4:5',
      baseUrl,
      timeoutMs: Number(process.env.OPENROUTER_TIMEOUT_MS ?? 120_000),
      outputStorage: images,
    })
  }
  if (provider === 'bfl') {
    const safetyTolerance = Number(process.env.BFL_SAFETY_TOLERANCE ?? 2)
    return new BflImageProvider({
      apiKey: process.env.BFL_API_KEY ?? '',
      model: process.env.BFL_IMAGE_MODEL?.trim() || 'flux-3-image-klein',
      resolution: process.env.BFL_IMAGE_RESOLUTION?.trim() || '768sq',
      aspectRatio: process.env.BFL_IMAGE_ASPECT_RATIO?.trim() || '4:5',
      safetyTolerance: Number.isInteger(safetyTolerance) && safetyTolerance >= 0 && safetyTolerance <= 7 ? safetyTolerance : 2,
      baseUrl,
      timeoutMs: Number(process.env.BFL_TIMEOUT_MS ?? 120_000),
      outputStorage: images,
    })
  }
  throw new Error(`IMAGE_PROVIDER="${provider}" không được hỗ trợ. Dùng "mock", "gemini", "openrouter" hoặc "bfl".`)
}
