import { apiFetch } from './api-client'
import { t, tServer } from '../i18n'

const parseError = async (response: Response, fallback: string) => {
  try {
    return tServer(((await response.json()) as { message?: string }).message) ?? fallback
  } catch {
    return fallback
  }
}

/** Lựa chọn cho phép phân tích tủ đồ: true = cho phép, false = từ chối, null = chưa hỏi. */
export async function fetchWardrobeAnalysisConsent(): Promise<boolean | null> {
  const response = await apiFetch('/api/wardrobe-analysis-consent')
  if (!response.ok) throw new Error(await parseError(response, t('Không tải được lựa chọn phân tích tủ đồ.')))
  return ((await response.json()) as { consent: boolean | null }).consent
}

export async function saveWardrobeAnalysisConsent(consent: boolean): Promise<boolean> {
  const response = await apiFetch('/api/wardrobe-analysis-consent', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ consent }),
  })
  if (!response.ok) throw new Error(await parseError(response, t('Không lưu được lựa chọn phân tích tủ đồ.')))
  return ((await response.json()) as { consent: boolean }).consent
}
