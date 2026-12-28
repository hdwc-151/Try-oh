import { LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { t } from '../../i18n'
import { authApi } from '../../services/auth-api'
import type { AuthUser } from '../../types/auth'

type LinkedAccountStepProps = {
  user: AuthUser
  onContinue: () => void
}

/** Link trong email có thể do người khác gửi: cho thấy đang vào tài khoản nào trước khi mở app. */
export function LinkedAccountStep({ user, onContinue }: LinkedAccountStepProps) {
  const [isLeaving, setIsLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const leave = async () => {
    setIsLeaving(true)
    setError(null)
    try {
      await authApi.logout()
      window.location.assign('/login')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể đăng xuất.'))
      setIsLeaving(false)
    }
  }

  return (
    <div className="mt-6 space-y-3 text-center">
      <p className="rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm leading-6 text-ink" role="status">
        {t('Bạn đang vào tài khoản')}<strong className="block break-all">{user.email}</strong>
      </p>
      <p className="text-xs leading-5 text-ink/70">{t('Nếu đây không phải email của bạn, hãy đăng xuất và đừng tải ảnh lên.')}</p>
      {error && <p className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-sm leading-6 text-red-700" role="alert">{error}</p>}
      <button type="button" onClick={onContinue} disabled={isLeaving} className="flex w-full items-center justify-center gap-2 rounded-2xl bg-ink px-5 py-3.5 text-sm font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50">{t('Vào Fitsy')}</button>
      <button type="button" onClick={() => void leave()} disabled={isLeaving} className="flex w-full items-center justify-center gap-2 rounded-2xl border border-black/15 bg-white px-5 py-3.5 text-sm font-bold text-ink transition hover:border-[#6E4BF2] hover:text-[#6E4BF2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E4BF2] disabled:cursor-not-allowed disabled:opacity-50">
        {isLeaving && <LoaderCircle size={17} className="animate-spin" />}
        {t('Không phải tôi, đăng xuất')}
      </button>
    </div>
  )
}
