import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';

import { authStorage } from '@/services/auth-storage';
import { darkBrand, darkColors, lightBrand, lightColors, ThemeContext, type ThemeValue } from './colors';

export type SchemePreference = 'system' | 'light' | 'dark';

export const schemeLabels: Record<SchemePreference, string> = {
  system: 'Theo hệ thống',
  light: 'Sáng',
  dark: 'Tối',
};

const STORAGE_KEY = 'fitsy.color-scheme';

type SchemePreferenceValue = { preference: SchemePreference; setPreference: (next: SchemePreference) => void };

const SchemePreferenceContext = createContext<SchemePreferenceValue>({ preference: 'system', setPreference: () => undefined });

const isPreference = (value: unknown): value is SchemePreference => value === 'system' || value === 'light' || value === 'dark';

/**
 * Đọc đồng bộ lựa chọn đã lưu ngay lúc dựng app (giống ngôn ngữ trong `i18n.ts`), để màn đầu tiên
 * sau splash đã đúng chế độ sáng/tối, không nháy theo chế độ của hệ thống rồi mới đổi.
 * Cùng khoá và cùng kho với `authStorage` (giá trị ngắn nên luôn lưu thẳng dưới khoá này).
 */
function readSavedPreference(): SchemePreference | null {
  try {
    const saved = Platform.OS === 'web' ? globalThis.localStorage?.getItem(STORAGE_KEY) ?? null : SecureStore.getItem(STORAGE_KEY);
    return isPreference(saved) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Chế độ sáng/tối của app: người dùng chọn Sáng, Tối hoặc Theo hệ thống (lưu trên máy).
 * Đồng thời báo cho phần native (Alert, bàn phím, thanh trạng thái) theo cùng chế độ qua `Appearance.setColorScheme`.
 */
export function SchemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState<SchemePreference>(() => readSavedPreference() ?? 'system');
  const system = useColorScheme();

  useEffect(() => {
    // Phòng khi đọc đồng bộ không được (vd. kho chưa sẵn sàng): đọc lại kiểu bất đồng bộ như trước.
    if (readSavedPreference() !== null) return;
    let cancelled = false;
    void authStorage.getItem(STORAGE_KEY).catch(() => null).then((saved) => {
      if (!cancelled && isPreference(saved)) setPreferenceState(saved);
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    // 'unspecified' trả quyền quyết định về cho hệ thống.
    Appearance.setColorScheme?.(preference === 'system' ? 'unspecified' : preference);
  }, [preference]);

  const setPreference = (next: SchemePreference) => {
    setPreferenceState(next);
    void authStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  };

  const scheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const theme = useMemo<ThemeValue>(() => (
    scheme === 'dark'
      ? { scheme, colors: darkColors, brand: darkBrand }
      : { scheme, colors: lightColors, brand: lightBrand }
  ), [scheme]);

  return (
    <SchemePreferenceContext.Provider value={{ preference, setPreference }}>
      <ThemeContext.Provider value={theme}>{children}</ThemeContext.Provider>
    </SchemePreferenceContext.Provider>
  );
}

export function useSchemePreference() {
  return useContext(SchemePreferenceContext);
}
