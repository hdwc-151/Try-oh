import { apiRequest } from '@/services/api-client';

/** Lựa chọn cho phép phân tích tủ đồ: true = cho phép, false = từ chối, null = chưa hỏi. */
export const wardrobeConsentQueryKey = ['wardrobe-analysis-consent'] as const;

export async function fetchWardrobeConsent(signal?: AbortSignal): Promise<boolean | null> {
  const result = await apiRequest<{ consent: boolean | null }>('/api/wardrobe-analysis-consent', { signal });
  return result.consent;
}

export async function saveWardrobeConsent(consent: boolean): Promise<boolean> {
  const result = await apiRequest<{ consent: boolean }>('/api/wardrobe-analysis-consent', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ consent }),
  });
  return result.consent;
}
