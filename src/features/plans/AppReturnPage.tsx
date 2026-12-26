import { useEffect } from 'react'
import { t } from '../../i18n'

/** Trang trung gian sau khi thanh toán từ app mobile: mở lại app Fitsy, kèm nút bấm nếu trình duyệt chặn tự mở. */
export function AppReturnPage({ link }: { link: string }) {
  useEffect(() => { window.location.replace(link) }, [link])
  return <main className="flex min-h-screen items-center justify-center bg-canvas px-6 text-center text-ink">
    <div className="max-w-sm space-y-4">
      <h1 className="text-xl font-bold">{t('Quay lại ứng dụng Fitsy')}</h1>
      <p className="text-sm text-ink/70">{t('Fitsy sẽ kiểm tra thanh toán và cập nhật gói ngay trong ứng dụng.')}</p>
      <a href={link} className="inline-block rounded-full bg-sage-600 px-5 py-3 text-sm font-bold text-white">{t('Mở ứng dụng Fitsy')}</a>
    </div>
  </main>
}
