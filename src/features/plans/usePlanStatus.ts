import { useCallback, useEffect, useRef, useState } from 'react'
import { planApi } from '../../services/plan-api'
import type { PlanSnapshot } from '../../types/plans'
import { t } from '../../i18n'

/** Phát khi máy chủ cho biết gói đã khác thông tin trang đang giữ (vd. giới hạn số món). */
export const PLAN_CHANGED_EVENT = 'fitsy:plan-changed'

export const usePlanStatus = () => {
  const [snapshot, setSnapshot] = useState<PlanSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // Chỉ nhận kết quả của lượt tải mới nhất: phản hồi cũ đến sau không ghi đè gói mới hơn.
  const latest = useRef(0)
  const reload = useCallback(async () => {
    const run = ++latest.current
    setLoading(true)
    setError(null)
    try {
      const next = await planApi.get()
      if (run === latest.current) setSnapshot(next)
    }
    catch (cause) { if (run === latest.current) setError(cause instanceof Error ? cause.message : t('Không thể tải gói đăng ký.')) }
    finally { if (run === latest.current) setLoading(false) }
  }, [])

  useEffect(() => { void reload() }, [reload])
  // Gói có thể đổi khi trang đang mở (nâng cấp, hết hạn, admin đổi): tải lại khi quay lại tab hoặc khi được báo.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== 'visible') return
      const run = ++latest.current
      void planApi.get().then((next) => { if (run === latest.current) setSnapshot(next) }).catch(() => undefined)
    }
    window.addEventListener(PLAN_CHANGED_EVENT, refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener(PLAN_CHANGED_EVENT, refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
  return { snapshot, loading, error, reload }
}
