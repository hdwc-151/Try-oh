import { File } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { wardrobePhotoMaxBytes, wardrobePhotoTypes } from '../../../src/shared/wardrobe/photo-intake';

const supportedMimeTypes = new Set<string>(wardrobePhotoTypes);

type ExpoMultipartFile = Blob & {
  name: string;
  type: string;
  bytes: () => Promise<Uint8Array<ArrayBuffer>>;
};

const mimeFromName = (name: string) => {
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  return '';
};

export function imageUploadFile(asset: ImagePickerAsset, fallbackName: string): ExpoMultipartFile {
  const localFile = asset.file ?? new File(asset.uri);
  if (localFile instanceof File && !localFile.exists) {
    throw new Error('Không thể đọc ảnh đã chọn. Vui lòng chọn lại ảnh.');
  }

  const uriMime = mimeFromName(localFile.name);
  const reported = (asset.mimeType || localFile.type || '').toLowerCase();
  const rawMimeType = supportedMimeTypes.has(reported) || reported === 'image/jpg'
    ? reported : uriMime || mimeFromName(asset.fileName || '');
  const mimeType = rawMimeType === 'image/jpg' ? 'image/jpeg' : rawMimeType;
  if (!supportedMimeTypes.has(mimeType)) {
    throw new Error('Ảnh cần có định dạng JPG, PNG hoặc WebP.');
  }

  const size = asset.fileSize ?? localFile.size;
  if (!size) throw new Error('Tệp ảnh không có dữ liệu.');
  if (size > wardrobePhotoMaxBytes) {
    throw new Error('Ảnh vượt quá 10 MB. Vui lòng chọn ảnh nhỏ hơn.');
  }

  const sourceName = localFile.name || asset.fileName || fallbackName;
  const name = /\.(jpe?g|png|webp)$/i.test(sourceName) ? sourceName : fallbackName;
  if (asset.file) {
    const file = asset.file.type === mimeType ? asset.file : new globalThis.File([asset.file], name, { type: mimeType });
    return file as ExpoMultipartFile;
  }
  return {
    name,
    type: mimeType,
    bytes: () => localFile.bytes(),
  } as ExpoMultipartFile;
}
