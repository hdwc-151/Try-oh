import * as SecureStore from 'expo-secure-store';

/**
 * SecureStore chỉ chắc chắn lưu được giá trị tới ~2 KB (Android có thể không lưu, các bản sau sẽ báo lỗi).
 * Phiên Supabase của tài khoản Google (kèm ảnh đại diện, metadata) có thể dài hơn, nên giá trị lớn được
 * chia thành nhiều mảnh, mỗi mảnh một khoá. Khoá gốc khi đó chỉ giữ dấu hiệu số mảnh.
 * Giá trị nhỏ vẫn lưu thẳng dưới khoá gốc như trước, nên dữ liệu đã lưu từ các bản cũ vẫn đọc được,
 * và chỗ khác đọc đồng bộ bằng `SecureStore.getItem` (ngôn ngữ, giao diện) vẫn đúng.
 */
const MAX_CHUNK_BYTES = 1800;
const CHUNK_MARKER = 'fitsy-chunked:v1:';

const chunkKey = (key: string, index: number) => `${key}__chunk_${index}`;

const utf8Length = (codePoint: number) => codePoint < 0x80 ? 1 : codePoint < 0x800 ? 2 : codePoint < 0x10000 ? 3 : 4;

/** Chia theo số byte UTF-8 (tên tiếng Việt chiếm 2–3 byte mỗi chữ), không cắt giữa một ký tự. */
function splitByBytes(value: string): string[] {
  const chunks: string[] = [];
  let current = '';
  let bytes = 0;
  for (const char of value) {
    const size = utf8Length(char.codePointAt(0) ?? 0);
    if (bytes + size > MAX_CHUNK_BYTES && current) {
      chunks.push(current);
      current = '';
      bytes = 0;
    }
    current += char;
    bytes += size;
  }
  if (current) chunks.push(current);
  return chunks;
}

const byteLength = (value: string) => {
  let bytes = 0;
  for (const char of value) bytes += utf8Length(char.codePointAt(0) ?? 0);
  return bytes;
};

const chunkCountOf = (raw: string | null) => {
  if (!raw?.startsWith(CHUNK_MARKER)) return 0;
  const count = Number(raw.slice(CHUNK_MARKER.length));
  return Number.isInteger(count) && count > 0 ? count : 0;
};

async function removeChunks(key: string, from: number, to: number) {
  const removals: Promise<void>[] = [];
  for (let index = from; index < to; index += 1) removals.push(SecureStore.deleteItemAsync(chunkKey(key, index)));
  await Promise.allSettled(removals);
}

export const authStorage = {
  getItem: async (key: string) => {
    const raw = await SecureStore.getItemAsync(key);
    const count = chunkCountOf(raw);
    if (!count) return raw;
    const parts = await Promise.all(Array.from({ length: count }, (_, index) => SecureStore.getItemAsync(chunkKey(key, index))));
    // Thiếu một mảnh thì coi như không có giá trị, không trả về chuỗi hỏng.
    return parts.every((part): part is string => typeof part === 'string') ? parts.join('') : null;
  },
  setItem: async (key: string, value: string) => {
    const previousCount = chunkCountOf(await SecureStore.getItemAsync(key).catch(() => null));
    if (byteLength(value) <= MAX_CHUNK_BYTES) {
      await SecureStore.setItemAsync(key, value);
      await removeChunks(key, 0, previousCount);
      return;
    }
    const chunks = splitByBytes(value);
    // Ghi các mảnh trước rồi mới ghi dấu hiệu, để không bao giờ có dấu hiệu trỏ tới mảnh chưa ghi.
    for (const [index, chunk] of chunks.entries()) {
      await SecureStore.setItemAsync(chunkKey(key, index), chunk);
    }
    await SecureStore.setItemAsync(key, CHUNK_MARKER + chunks.length);
    await removeChunks(key, chunks.length, previousCount);
  },
  removeItem: async (key: string) => {
    const count = chunkCountOf(await SecureStore.getItemAsync(key).catch(() => null));
    await SecureStore.deleteItemAsync(key);
    await removeChunks(key, 0, count);
  },
};
