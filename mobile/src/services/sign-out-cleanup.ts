import { Directory, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import { Platform } from 'react-native';

import { clearNotificationPrefs } from '@/hooks/use-notification-prefs';
import { forgetRole } from '@/services/account-role-store';
import {
  clearLastRecommendations,
  clearLocalSavedLooks,
  clearLocalWornLog,
  clearPendingExtract,
  clearPendingGeneration,
  clearTryOnSelection,
  clearWardrobePageSize,
  clearWeatherCity,
  clearWeatherPlace,
} from '@/services/device-store';
import { clearPublishing } from '@/services/publish-queue';
import { clearWardrobePhotos } from '@/services/wardrobe-photo-drafts';

/** Thư mục tạm của expo-image-picker và expo-image-manipulator. */
const PHOTO_FOLDERS = new Set(['ImagePicker', 'ImageManipulator']);
/**
 * Tệp xuất dữ liệu (Cài đặt › Dữ liệu), ảnh bộ đồ tải về để đăng (saved-outfit-photos.tsx) và ảnh thẻ chia sẻ
 * (react-native-view-shot). Không xoá cả thư mục cache: expo-asset cũng để tài nguyên của app ở đó.
 */
const PRIVATE_FILE_PREFIXES = ['fitsy-du-lieu-', 'outfit-', 'ReactNative-snapshot-image'];
/** Trên iOS ảnh vừa chọn có thể nằm ngay trong cache với tên UUID. */
const PICKED_PHOTO_NAME = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\.(jpe?g|png|webp|heic|heif)$/i;

function clearPrivateCacheFiles() {
  for (const entry of new Directory(Paths.cache).list()) {
    const isPrivate = entry instanceof Directory
      ? PHOTO_FOLDERS.has(entry.name)
      : PRIVATE_FILE_PREFIXES.some((prefix) => entry.name.startsWith(prefix)) || PICKED_PHOTO_NAME.test(entry.name);
    if (!isPrivate) continue;
    try {
      entry.delete();
    } catch { /* Tệp đang được dùng: bỏ qua, xoá tiếp các tệp khác. */ }
  }
}

/**
 * Dọn dữ liệu riêng của tài khoản còn lưu trên máy khi đăng xuất (kể cả khi phiên bị thu hồi từ xa):
 * vị trí và thành phố thời tiết, tùy chọn thông báo, số món mỗi trang tủ đồ, gợi ý đã lưu, role đã nhớ,
 * bộ đã lưu/lịch sử mặc kiểu cũ chưa tải lên (để không bị tải vào tài khoản đăng nhập sau),
 * bài đang đăng dở, ảnh nháp tủ đồ, món đang chọn ở phòng thử, tệp xuất dữ liệu, ảnh tạm và bộ nhớ đệm ảnh. Giữ lại lựa chọn của máy: giao diện sáng/tối, ngôn ngữ.
 * Lỗi từng phần không chặn việc đăng xuất.
 */
export async function clearDeviceDataOnSignOut(userId: string | undefined) {
  const tasks: Promise<unknown>[] = [
    clearWeatherPlace(),
    clearWeatherCity(),
    clearNotificationPrefs(),
    clearWardrobePageSize(),
    clearLocalWornLog(),
    clearLocalSavedLooks(),
  ];
  if (userId) tasks.push(clearLastRecommendations(userId), clearPendingExtract(userId), clearPendingGeneration(userId), clearTryOnSelection(userId), forgetRole(userId), clearPublishing(userId));
  if (Platform.OS !== 'web') {
    tasks.push(Promise.resolve().then(clearPrivateCacheFiles), Image.clearMemoryCache(), Image.clearDiskCache());
    if (userId) tasks.push(Promise.resolve().then(() => clearWardrobePhotos(userId)));
  }
  await Promise.allSettled(tasks);
}
