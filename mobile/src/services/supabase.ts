import { createClient, type Session } from '@supabase/supabase-js';

import { authStorage } from './auth-storage';
import { t } from '@/i18n';

const configuredSupabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
const configuredSupabaseKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
const validSupabaseUrl = Boolean(
  configuredSupabaseUrl
  && /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(configuredSupabaseUrl)
  && !/placeholder|your_project/i.test(configuredSupabaseUrl),
);
const validSupabaseKey = Boolean(
  configuredSupabaseKey
  && configuredSupabaseKey.startsWith('sb_publishable_')
  && configuredSupabaseKey.length > 30
  && !/xxx|placeholder/i.test(configuredSupabaseKey),
);

const supabaseUrl = validSupabaseUrl ? configuredSupabaseUrl! : 'https://placeholder.supabase.co';
const supabaseKey = validSupabaseKey ? configuredSupabaseKey! : 'placeholder-key';

export const authConfigurationError =
  validSupabaseUrl && validSupabaseKey
    ? null
    : t('Ứng dụng chưa được cấu hình kết nối tài khoản. Vui lòng cài bản cập nhật mới.');

/**
 * Khoá lưu phiên trong bộ nhớ máy. Đặt rõ bằng đúng giá trị mặc định của supabase-js
 * (`sb-<mã project>-auth-token`) để phiên đã lưu từ các bản trước vẫn đọc được, và để app tự
 * đọc/xoá phiên khi supabase-js không làm được (mất mạng).
 */
export const authStorageKey = `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    storage: authStorage,
    storageKey: authStorageKey,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});

export class AuthSessionTimeoutError extends Error {
  constructor() {
    super(t('Khôi phục phiên đăng nhập quá thời gian.'));
    this.name = 'AuthSessionTimeoutError';
  }
}

export async function getSessionWithTimeout(timeoutMs = 10_000) {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      supabase.auth.getSession(),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new AuthSessionTimeoutError()), timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

const isStoredSession = (value: unknown): value is Session => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Session>;
  return typeof candidate.access_token === 'string'
    && typeof candidate.refresh_token === 'string'
    && typeof candidate.user?.id === 'string';
};

/**
 * Phiên đang nằm trong bộ nhớ máy, đọc thẳng không qua supabase-js (không làm mới, không cần mạng).
 * Dùng khi mở app lúc mất mạng: supabase-js chờ làm mới token hết hạn rất lâu rồi báo lỗi, nhưng
 * phiên vẫn còn trong máy và sẽ được làm mới khi có mạng lại.
 */
export async function readStoredSession(): Promise<Session | null> {
  const raw = await authStorage.getItem(authStorageKey).catch(() => null);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    // Bản cũ của supabase-js bọc phiên trong `currentSession`.
    const session = isStoredSession(parsed)
      ? parsed
      : isStoredSession((parsed as { currentSession?: unknown } | null)?.currentSession)
        ? (parsed as { currentSession: Session }).currentSession
        : null;
    return session;
  } catch {
    return null;
  }
}

/** Xoá hẳn phiên khỏi bộ nhớ máy, dùng khi `signOut` của supabase-js lỗi (mất mạng) và không tự xoá. */
export async function removeStoredSession() {
  await Promise.allSettled([
    authStorage.removeItem(authStorageKey),
    authStorage.removeItem(`${authStorageKey}-code-verifier`),
    authStorage.removeItem(`${authStorageKey}-user`),
  ]);
}
