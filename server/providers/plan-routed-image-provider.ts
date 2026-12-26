import type { GenerateImageInput, GeneratedImage, ImageProvider } from './image-provider.js'

/** Gói Free và admin tạo ảnh bằng `vilao`; gói trả phí dùng `main`. */
export class PlanRoutedImageProvider implements ImageProvider {
  constructor(private readonly main: ImageProvider, private readonly vilao: ImageProvider) {}

  generate(input: GenerateImageInput): Promise<GeneratedImage> {
    return (input.preferVilao ? this.vilao : this.main).generate(input)
  }

  clearCache() {
    this.main.clearCache?.()
    this.vilao.clearCache?.()
  }
}
