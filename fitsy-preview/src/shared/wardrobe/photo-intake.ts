export const wardrobePhotoBatchLimit = 5
export const wardrobePhotoMaxBytes = 10 * 1024 * 1024
export const wardrobePhotoTypes = ['image/jpeg', 'image/png', 'image/webp'] as const
export const wardrobePhotoDraftLifetime = 24 * 60 * 60 * 1000

export function collectWardrobePhotos<T>(files: readonly T[], occupied: number, valid: (file: T) => boolean) {
  const available = Math.max(0, wardrobePhotoBatchLimit - occupied)
  const accepted: T[] = []
  let rejected = 0
  let overflow = 0
  for (const file of files) {
    if (!valid(file)) rejected++
    else if (accepted.length === available) overflow++
    else accepted.push(file)
  }
  return { accepted, rejected, overflow }
}
