import { wardrobePhotoTypes } from '../../../shared/wardrobe/photo-intake'

const mimeFromExtension: Record<string, string> = { jpeg: 'image/jpeg', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }
const mimeTypes = new Set<string>(wardrobePhotoTypes)

export function wardrobeFile(file: File): File | null {
  const reported = file.type === 'image/jpg' ? 'image/jpeg' : file.type
  const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
  const type = reported && reported !== 'application/octet-stream' ? reported : mimeFromExtension[extension]
  if (!type || !mimeTypes.has(type)) return null
  return type === file.type ? file : new File([file], file.name, { type, lastModified: file.lastModified })
}
