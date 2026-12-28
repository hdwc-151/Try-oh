import { apiFetch } from './api-client'

export type OnboardingStatus = 'completed' | 'skipped'

/** Trạng thái thiết lập ban đầu trên máy chủ; null = chưa hoàn tất/bỏ qua lần nào. */
export async function fetchOnboardingStatus(): Promise<OnboardingStatus | null> {
  const response = await apiFetch('/api/onboarding')
  if (!response.ok) throw new Error('onboarding_status_failed')
  return ((await response.json()) as { status: OnboardingStatus | null }).status
}

export async function saveOnboardingStatus(status: OnboardingStatus): Promise<OnboardingStatus> {
  const response = await apiFetch('/api/onboarding', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  })
  if (!response.ok) throw new Error('onboarding_status_failed')
  return ((await response.json()) as { status: OnboardingStatus }).status
}
