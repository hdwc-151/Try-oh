import { useQuery } from '@tanstack/react-query';

import { apiRequest } from '@/services/api-client';

/** Cờ tính năng do admin bật/tắt trên web (trang admin → Tính năng). Khớp server/features/types.ts. */
export type FeatureKey = 'koc' | 'shop' | 'social' | 'ai_extract' | 'try_on' | 'live_preview' | 'recommendations' | 'billing' | 'lookbook' | 'follow';
export type FeatureFlags = Record<FeatureKey, boolean>;

/** Chưa tải được cấu hình: KOC theo EXPO_PUBLIC_FEATURE_KOC, tính năng chưa mở thì tắt, còn lại bật. Máy chủ vẫn tự chặn tính năng đang tắt. */
const DEFAULT_FLAGS: FeatureFlags = {
  koc: process.env.EXPO_PUBLIC_FEATURE_KOC === 'true',
  shop: true,
  social: true,
  ai_extract: true,
  try_on: true,
  live_preview: true,
  recommendations: true,
  billing: true,
  lookbook: false,
  follow: false,
};

export const featureFlagsKey = ['feature-flags'] as const;

async function fetchFeatureFlags(): Promise<Partial<FeatureFlags>> {
  const body = await apiRequest<{ features?: Partial<Record<string, unknown>> }>('/api/config', { timeoutMs: 8_000 });
  const flags: Partial<FeatureFlags> = {};
  for (const key of Object.keys(DEFAULT_FLAGS) as FeatureKey[]) {
    const value = body.features?.[key];
    if (typeof value === 'boolean') flags[key] = value;
  }
  return flags;
}

/** Tải lại khi mở app và mỗi 5 phút dùng app, nên admin đổi cờ thì app đổi theo mà không cần cập nhật. */
export function useFeatureFlags(): FeatureFlags {
  const query = useQuery({
    queryKey: featureFlagsKey,
    queryFn: fetchFeatureFlags,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return { ...DEFAULT_FLAGS, ...query.data };
}

export const useFeature = (key: FeatureKey): boolean => useFeatureFlags()[key];
