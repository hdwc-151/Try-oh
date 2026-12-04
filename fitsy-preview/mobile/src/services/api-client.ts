import { fetch as expoFetch } from 'expo/fetch';

import { AuthSessionTimeoutError, getSessionWithTimeout, supabase } from './supabase';

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const apiConfigurationError = !configuredApiUrl
  ? 'Ứng dụng chưa được cấu hình máy chủ. Vui lòng cài bản cập nhật mới.'
  : null;
export const apiBaseUrl = (configuredApiUrl || 'https://unconfigured.invalid').replace(/\/$/, '');
/** Địa chỉ trang web Fitsy (dùng cho liên kết chia sẻ); mặc định trùng máy chủ API. */
export const webBaseUrl = (process.env.EXPO_PUBLIC_WEB_URL?.trim() || apiBaseUrl).replace(/\/$/, '');
// Store builds (Google Play / App Store) must not reach external payment gateways;
// the backend enforces this from the channel header.
const clientChannel = process.env.EXPO_PUBLIC_BILLING_MODE === 'external' ? 'direct' : 'store';

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code?: string) {
    super(message);
    this.name = 'ApiError';
  }
}

type ApiRequestInit = RequestInit & {
  timeoutMs?: number;
  expectedUserId?: string;
};

const readTimeoutMs = 30_000;
const writeTimeoutMs = 150_000;

export async function apiRequest<T>(path: string, init: ApiRequestInit = {}): Promise<T> {
  if (apiConfigurationError) throw new ApiError(apiConfigurationError, 503, 'configuration_missing');
  const { timeoutMs: configuredTimeoutMs, expectedUserId, ...requestInit } = init;
  const method = (requestInit.method ?? 'GET').toUpperCase();
  const isReadRequest = ['GET', 'HEAD', 'OPTIONS'].includes(method);
  const timeoutMs = configuredTimeoutMs ?? (isReadRequest ? readTimeoutMs : writeTimeoutMs);
  const isMultipartUpload = requestInit.body instanceof FormData;
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (requestInit.signal?.aborted) controller.abort();
  else requestInit.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    const { data } = await getSessionWithTimeout(Math.min(timeoutMs, 10_000));
    if (expectedUserId && data.session?.user.id !== expectedUserId) {
      throw new ApiError('Tài khoản đã thay đổi. Mở lại Tủ đồ để tiếp tục.', 401, 'account_changed');
    }
    const headers = new Headers(requestInit.headers);
    if (data.session?.access_token) {
      headers.set('Authorization', 'Bearer ' + data.session.access_token);
    }
    if (!isReadRequest) headers.set('X-Fitting-Room-Request', '1');
    if (expectedUserId) headers.set('X-Fitsy-Account', expectedUserId);
    headers.set('X-Client-Channel', clientChannel);
    const request = () => expoFetch(apiBaseUrl + path, {
      ...requestInit,
      headers,
      signal: controller.signal,
    });
    response = await request();
    if (response.status === 401 && data.session?.refresh_token) {
      const refreshed = await supabase.auth.refreshSession({
        refresh_token: data.session.refresh_token,
      });
      const accessToken = refreshed.data.session?.access_token;
      if (!refreshed.error && accessToken && accessToken !== data.session.access_token
        && (!expectedUserId || refreshed.data.session?.user.id === expectedUserId)) {
        headers.set('Authorization', 'Bearer ' + accessToken);
        response = await request();
      }
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (__DEV__) console.warn('API request failed:', method, path, error);
    const timedOut = error instanceof AuthSessionTimeoutError
      || (controller.signal.aborted && !requestInit.signal?.aborted);
    throw new ApiError(
      timedOut
        ? 'Máy chủ phản hồi quá lâu. Vui lòng thử lại sau ít phút.'
        : isMultipartUpload
        ? 'Không thể tải ảnh lên máy chủ. Vui lòng thử lại với ảnh khác.'
        : 'Kết nối tới máy chủ bị gián đoạn. Vui lòng thử lại.',
      0,
      timedOut ? 'request_timeout' : isMultipartUpload ? 'upload_failed' : 'network_error',
    );
  } finally {
    clearTimeout(timeout);
    requestInit.signal?.removeEventListener('abort', onExternalAbort);
  }

  if (!response.ok) {
    const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
    throw new ApiError(body.message ?? 'Không thể kết nối máy chủ.', response.status, body.code);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

/**
 * Nguồn ảnh kèm token. `width` xin ảnh thu nhỏ máy chủ tạo sẵn (`/uploads/:key?w=`) cho các
 * màn lưới, tải nhẹ hơn ảnh gốc nhiều lần; ảnh ngoài (http, file) giữ nguyên.
 */
export function protectedImageSource(path: string | null | undefined, accessToken?: string, width?: 160 | 320 | 640) {
  if (!path) return undefined;
  try {
    const url = new URL(path, apiBaseUrl + '/');
    const privateImage = url.origin === new URL(apiBaseUrl).origin && url.pathname.startsWith('/uploads/');
    if (width && privateImage && !url.search) url.searchParams.set('w', String(width));
    return {
      uri: url.toString(),
      headers: privateImage && accessToken ? { Authorization: 'Bearer ' + accessToken } : undefined,
    };
  } catch {
    return undefined;
  }
}
