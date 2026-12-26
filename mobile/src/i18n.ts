import * as SecureStore from 'expo-secure-store';
import * as Updates from 'expo-updates';
import { DevSettings, Platform } from 'react-native';

import { localeOf, translate } from '../../src/shared/i18n/translate';
import { isWardrobeLanguage, type WardrobeLanguage } from '../../src/shared/wardrobe/ui-language';

/** Cùng khoá với lựa chọn ngôn ngữ của tủ đồ mẫu trước đây. */
export const LANGUAGE_KEY = 'fitsy.wardrobe-language';

function readSaved(): string | null {
  try {
    return Platform.OS === 'web' ? globalThis.localStorage?.getItem(LANGUAGE_KEY) ?? null : SecureStore.getItem(LANGUAGE_KEY);
  } catch {
    return null;
  }
}

function deviceLanguage(): WardrobeLanguage {
  const locale = new Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
  return locale.startsWith('vi') ? 'vi' : 'en';
}

/**
 * Ngôn ngữ của app, đọc đồng bộ một lần ở lần gọi `t` đầu tiên (không phụ thuộc thứ tự nạp module).
 * Đổi ngôn ngữ thì lưu rồi tải lại app, để cả những câu khai báo sẵn ở cấp module cũng đổi theo.
 */
let current: WardrobeLanguage | null = null;

export function appLanguage(): WardrobeLanguage {
  if (current === null) {
    const saved = readSaved();
    current = isWardrobeLanguage(saved) ? saved : deviceLanguage();
  }
  return current;
}

/** Dịch thông báo do máy chủ trả về (tiếng Việt) nếu có trong từ điển; không có thì giữ nguyên. */
export function tServer(message: string | null | undefined): string | undefined {
  return message ? t(message) : undefined;
}

export function t(source: string, ...args: unknown[]): string {
  return translate(appLanguage(), source, args);
}

export function appLocale() {
  return localeOf(appLanguage());
}

export async function setAppLanguage(next: WardrobeLanguage) {
  if (next === appLanguage()) return;
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(LANGUAGE_KEY, next);
    else SecureStore.setItem(LANGUAGE_KEY, next);
  } catch { /* bỏ qua */ }
  current = next;
  if (Platform.OS === 'web') { globalThis.location?.reload(); return; }
  if (__DEV__ || !Updates.isEnabled) DevSettings.reload('language');
  else await Updates.reloadAsync();
}
