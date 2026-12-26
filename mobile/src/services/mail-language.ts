import { appLanguage } from '@/i18n';
import { apiRequest } from '@/services/api-client';
import { authStorage } from '@/services/auth-storage';

const SYNCED_KEY = 'fitsy.mail-language';

/** Như web (`src/services/mail-language.ts`): email gửi cho tài khoản này theo ngôn ngữ đang dùng trong app. */
export async function syncMailLanguage(userId: string): Promise<void> {
  const current = `${userId}.${appLanguage()}`;
  try {
    if (await authStorage.getItem(SYNCED_KEY) === current) return;
    await apiRequest('/api/auth/mail-language', { method: 'PUT' });
    await authStorage.setItem(SYNCED_KEY, current);
  } catch { /* gửi lại ở lần mở sau */ }
}
