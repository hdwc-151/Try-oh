import { appLanguage, setAppLanguage } from '@/i18n';
import type { WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';

/**
 * Ngôn ngữ dùng cho tủ đồ mẫu và các bản dịch có sẵn: chính là ngôn ngữ của app.
 * Đổi ở đây là đổi cho cả app (lưu rồi tải lại app).
 */
export function useWardrobeLanguage() {
  return {
    language: appLanguage(),
    setLanguage(next: WardrobeLanguage) {
      void setAppLanguage(next);
    },
  };
}
