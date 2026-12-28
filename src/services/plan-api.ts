import { apiFetch, shareInflight } from './api-client'
import type { PlanSnapshot } from '../types/plans'
import { t, tServer } from '../i18n'

const fetchPlan = async (): Promise<PlanSnapshot> => {
  const response = await apiFetch('/api/plans', { cache: 'no-store' })
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { message?: string } | null
    throw new Error(tServer(body?.message) ?? t('Không thể tải thông tin gói đăng ký.'))
  }
  return response.json() as Promise<PlanSnapshot>
}

export const planApi = {
  get: (): Promise<PlanSnapshot> => shareInflight('/api/plans', fetchPlan),
}
