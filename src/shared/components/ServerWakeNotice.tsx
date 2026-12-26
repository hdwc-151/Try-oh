import { LoaderCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { t } from '../../i18n'
import { SERVER_WAKE_EVENT } from '../../services/api-client'

/** Dòng nhỏ báo máy chủ đang khởi động lại sau thời gian nghỉ, để trang không trông như bị treo. */
export function ServerWakeNotice() {
  const [waking, setWaking] = useState(false)
  useEffect(() => {
    const onWake = (event: Event) => setWaking(Boolean((event as CustomEvent<boolean>).detail))
    window.addEventListener(SERVER_WAKE_EVENT, onWake)
    return () => window.removeEventListener(SERVER_WAKE_EVENT, onWake)
  }, [])
  if (!waking) return null
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 top-3 z-[90] flex -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-canvas shadow-lg"
    >
      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
      {t('Máy chủ đang khởi động, chờ khoảng nửa phút…')}
    </div>
  )
}
