const UPLOADABLE = ['image/jpeg', 'image/png', 'image/webp']

/** Ảnh mẫu lúc chạy IMAGE_PROVIDER=mock là SVG, máy chủ không nhận khi đăng bài: vẽ lại thành PNG. */
async function toPng(blob: Blob): Promise<Blob> {
  const url = URL.createObjectURL(blob)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    canvas.getContext('2d')!.drawImage(image, 0, 0)
    return await new Promise((resolve, reject) => canvas.toBlob((png) => (png ? resolve(png) : reject(new Error('canvas is empty'))), 'image/png'))
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Ảnh mặt trước của một bộ đã lưu, dưới dạng File để đăng như ảnh chọn từ máy. */
export async function outfitPhotoFile(outfit: { id: string; frontImageUrl: string }): Promise<File> {
  const url = outfit.frontImageUrl
  // proxy=1: máy chủ trả thẳng ảnh thay vì chuyển hướng sang R2, nơi trình duyệt không được fetch.
  const response = await fetch(url.startsWith('/') ? url + (url.includes('?') ? '&' : '?') + 'proxy=1' : url)
  if (!response.ok) throw new Error(`outfit photo HTTP ${response.status}`)
  let blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('outfit photo is not an image')
  if (!UPLOADABLE.includes(blob.type)) blob = await toPng(blob)
  return new File([blob], `${outfit.id}.${blob.type.slice(6)}`, { type: blob.type })
}
