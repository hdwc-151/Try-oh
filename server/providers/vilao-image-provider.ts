import type { ImageStorage } from '../storage/image-storage.js'
import type { GenerateImageInput, GeneratedImage } from './image-provider.js'
import { MATCH_PERSON_ASPECT } from './aspect-ratio.js'
import { ImageProviderError } from './image-provider-error.js'
import { OpenRouterImageProvider, type LoadedImage } from './openrouter-image-provider.js'
import { sendWithVilaoSize, vilaoSizes } from './vilao-size.js'

const VILAO_IMAGE_EDIT_URL = 'https://api.vilao.ai/v1/images/edits'

export type VilaoImageProviderOptions = {
  apiKey: string
  model: string
  baseUrl: string
  outputStorage: ImageStorage
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

const publicError = (error: ImageProviderError): ImageProviderError => {
  const status = error.statusCode
  if (error.code === 'invalid_input') return error
  if (error.code === 'timeout') {
    return new ImageProviderError('timeout', 504, 'Dịch vụ tạo ảnh xử lý quá thời gian. Vui lòng thử lại.', { cause: error })
  }
  if (status === 429) {
    return new ImageProviderError('quota_exceeded', 429, 'Dịch vụ tạo ảnh đang giới hạn tốc độ. Vui lòng đợi một lát rồi thử lại.', { cause: error })
  }
  if (error.code === 'content_rejected') {
    return new ImageProviderError('content_rejected', 422, 'Dịch vụ tạo ảnh không trả về ảnh. Hãy thử ảnh đầu vào khác.', { cause: error })
  }
  // 503 là hàng đợi AI đầy, câu báo của hàng đợi đã đúng sẵn.
  if (status === 503) return error
  return new ImageProviderError('provider_unavailable', 502, 'Không thể kết nối dịch vụ tạo ảnh. Vui lòng thử lại.', { cause: error })
}

/** Thử đồ qua Vilao (API ảnh kiểu OpenAI); phần đọc ảnh, prompt và lưu kết quả dùng chung với OpenRouter. */
export class VilaoImageProvider extends OpenRouterImageProvider {
  constructor(options: VilaoImageProviderOptions) {
    super({ ...options, resolution: '', aspectRatio: MATCH_PERSON_ASPECT })
  }

  override async generate(input: GenerateImageInput): Promise<GeneratedImage> {
    try {
      return await super.generate(input)
    } catch (error) {
      if (!(error instanceof ImageProviderError)) throw error
      const detail = error.cause instanceof Error ? error.cause.message : error.message
      console.warn(`[try-on] Vilao ${this.options.model} failed [${error.code}]: ${detail.slice(0, 500)}`)
      throw publicError(error)
    }
  }

  protected override requestImage(images: LoadedImage[], prompt: string, aspectRatio: string): Promise<Response> {
    return sendWithVilaoSize(vilaoSizes(this.options.model, aspectRatio), (size) => this.sendEdit(images, prompt, size))
  }

  private sendEdit(images: LoadedImage[], prompt: string, size: string): Promise<Response> {
    const { apiKey, model } = this.options
    const form = new FormData()
    form.append('model', model)
    form.append('prompt', prompt)
    form.append('n', '1')
    form.append('size', size)
    // Vilao chỉ nhận nhiều ảnh qua trường `image[]`.
    const field = images.length > 1 ? 'image[]' : 'image'
    images.forEach((image, index) => {
      const extension = image.mimeType.split('/')[1] || 'png'
      form.append(field, new Blob([Buffer.from(image.data, 'base64')], { type: image.mimeType }), `reference-${index + 1}.${extension}`)
    })
    return this.fetchImpl(VILAO_IMAGE_EDIT_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
      signal: AbortSignal.timeout(this.timeoutMs),
    })
  }
}
