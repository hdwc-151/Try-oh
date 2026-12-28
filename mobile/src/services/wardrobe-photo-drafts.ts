import * as Clipboard from 'expo-clipboard';
import { Directory, EncodingType, File, Paths } from 'expo-file-system';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';
import { imageUploadFile } from '@/services/image-upload';
import { wardrobePhotoBatchLimit, wardrobePhotoDraftLifetime, wardrobePhotoMaxBytes, wardrobePhotoTypes } from '../../../src/shared/wardrobe/photo-intake';

export type ExtractPhotoKind = 'outfit' | 'single';
type PhotoMetadata = {
  kind: ExtractPhotoKind;
  mimeType: string;
  fileName: string;
  width: number;
  height: number;
};
export type WardrobePhotoDraft = { id: string; kind: ExtractPhotoKind; asset: ImagePickerAsset; persisted: boolean };

const nextId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
const validId = /^[a-z0-9]+-[a-z0-9]{1,8}$/;
const validTypes = new Set<string>(wardrobePhotoTypes);
const expired = (id: string) => Date.now() - parseInt(id.split('-')[0], 36) >= wardrobePhotoDraftLifetime;
const fileNameFor = (type: string) => 'photo.' + (type === 'image/jpeg' ? 'jpg' : type.slice(6));

function accountFolder(userId: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(userId)) throw new Error('Invalid wardrobe account');
  return new Directory(Paths.cache, 'fitsy-wardrobe-drafts', userId);
}

async function writeDraft(userId: string, metadata: PhotoMetadata, save: (image: File) => Promise<void>): Promise<WardrobePhotoDraft> {
  const id = nextId();
  const folder = new Directory(accountFolder(userId), id);
  folder.create({ intermediates: true });
  const image = new File(folder, fileNameFor(metadata.mimeType));
  try {
    await save(image);
    const index = new File(folder, 'photo.json');
    index.create();
    await index.write(JSON.stringify(metadata));
    return { id, kind: metadata.kind, asset: { ...metadata, uri: image.uri, fileSize: image.size }, persisted: true };
  } catch (error) {
    if (folder.exists) folder.delete();
    throw error;
  }
}

export function stageWardrobePhoto(userId: string, kind: ExtractPhotoKind, asset: ImagePickerAsset) {
  const upload = imageUploadFile(asset, 'photo.jpg');
  if (Platform.OS === 'web') return Promise.resolve({ id: nextId(), kind, asset, persisted: false });
  const metadata = { kind, mimeType: upload.type, fileName: upload.name, width: asset.width, height: asset.height };
  return writeDraft(userId, metadata, destination => new File(asset.uri).copy(destination))
    .catch(() => ({ id: nextId(), kind, asset, persisted: false }));
}

export async function pasteWardrobePhoto(userId: string, kind: ExtractPhotoKind): Promise<WardrobePhotoDraft | null> {
  const value = await Clipboard.getImageAsync({ format: 'png' });
  const prefix = 'data:image/png;base64,';
  if (!value?.data.startsWith(prefix)) return null;
  const bytes = Math.floor((value.data.length - prefix.length) * 3 / 4) - (value.data.endsWith('==') ? 2 : value.data.endsWith('=') ? 1 : 0);
  if (bytes <= 0 || bytes > wardrobePhotoMaxBytes) throw new RangeError('Invalid clipboard photo size');
  const metadata = { kind, mimeType: 'image/png', fileName: 'photo.png', width: value.size.width, height: value.size.height };
  if (Platform.OS === 'web') {
    const blob = await (await fetch(value.data)).blob();
    const file = new globalThis.File([blob], metadata.fileName, { type: metadata.mimeType });
    return { id: nextId(), kind, asset: { ...metadata, uri: value.data, file, fileSize: file.size }, persisted: false };
  }
  return writeDraft(userId, metadata, async image => {
    image.create();
    await image.write(value.data.slice(prefix.length), { encoding: EncodingType.Base64 });
  });
}

export async function loadWardrobePhotos(userId: string): Promise<WardrobePhotoDraft[]> {
  if (Platform.OS === 'web') return [];
  const account = accountFolder(userId);
  if (!account.exists) return [];
  const photos: WardrobePhotoDraft[] = [];
  const folders = account.list().filter(item => item instanceof Directory && validId.test(item.name));
  for (const folder of folders.sort((a, b) => a.name.localeCompare(b.name))) {
    if (expired(folder.name)) {
      folder.delete();
      continue;
    }
    const index = new File(folder, 'photo.json');
    if (!index.exists) continue;
    try {
      const metadata = JSON.parse(await index.text()) as PhotoMetadata;
      if (!validTypes.has(metadata.mimeType) || !['outfit', 'single'].includes(metadata.kind)) continue;
      const image = new File(folder, fileNameFor(metadata.mimeType));
      if (image.exists && image.size > 0 && image.size <= wardrobePhotoMaxBytes) {
        photos.push({ id: folder.name, kind: metadata.kind, asset: { ...metadata, uri: image.uri, fileSize: image.size }, persisted: true });
      }
    } catch { /* Ảnh dở dang sẽ được dọn khi hết hạn. */ }
  }
  return photos.slice(0, wardrobePhotoBatchLimit);
}

export function removeWardrobePhoto(userId: string, draft: WardrobePhotoDraft) {
  if (!draft.persisted || Platform.OS === 'web' || !validId.test(draft.id)) return;
  const folder = new Directory(accountFolder(userId), draft.id);
  if (folder.exists) {
    const index = new File(folder, 'photo.json');
    if (index.exists) index.delete();
    folder.delete();
  }
}

/** Xoá mọi ảnh nháp của một tài khoản (khi đăng xuất). */
export function clearWardrobePhotos(userId: string) {
  const folder = accountFolder(userId);
  if (folder.exists) folder.delete();
}
