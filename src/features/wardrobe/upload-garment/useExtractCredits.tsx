import { useCallback, useEffect, useState } from 'react'
import { appLanguage } from '../../../i18n'
import { tryOnApi } from '../../../services/try-on-api'
import { extractPhotoCopy } from '../../../shared/wardrobe/intake-copy'
import type { CreditStatus } from '../../../types/fitting-room'

/**
 * Lượt tạo ảnh còn lại cho hộp tách đồ (giống app): hiện trước khi bấm "Tách",
 * hết lượt thì khoá nút thay vì để máy chủ báo lỗi 402 sau khi đã chọn ảnh.
 */
export function useExtractCredits() {
  const [credits, setCredits] = useState<CreditStatus | null | undefined>(undefined)
  const refresh = useCallback(() => {
    tryOnApi.getCredits().then(setCredits).catch(() => setCredits(null))
  }, [])
  useEffect(() => { refresh() }, [refresh])
  // undefined: đang tải; null: không tải được (để máy chủ tự kiểm tra, không khoá nhầm).
  const noCredits = Boolean(credits && !credits.unlimited && (credits.remaining ?? 0) <= 0)
  return { credits, noCredits, refresh }
}

export function ExtractCreditsLine({ credits }: { credits: CreditStatus | null | undefined }) {
  if (credits === null) return null
  const copy = extractPhotoCopy[appLanguage()]
  const empty = Boolean(credits && !credits.unlimited && (credits.remaining ?? 0) <= 0)
  const text = credits === undefined ? copy.checking
    : credits.unlimited ? copy.unlimited
      : empty ? copy.noCredits
        : copy.credits(credits.remaining ?? 0)
  // Không dùng role="status": hộp đã có vùng thông báo riêng (ảnh chờ, lỗi); hai vùng status làm trình đọc màn hình đọc chồng.
  return <p className={'text-xs ' + (empty ? 'font-semibold text-red-700' : 'text-ink/70')}>{text}</p>
}
