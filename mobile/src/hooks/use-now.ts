import { useEffect, useState } from 'react';
import { t } from '@/i18n';

/** Thời điểm hiện tại, cập nhật mỗi `intervalMs` (cho đồng hồ đếm ngược). */
export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** "Còn 2 giờ 15 phút", "Còn 45 giây", "Đã kết thúc". */
export function formatRemaining(expiresAt: number, now: number) {
  const seconds = Math.floor((expiresAt - now) / 1000);
  if (seconds <= 0) return t('Đã kết thúc');
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return t('Còn {0} ngày {1} giờ', days, hours);
  if (hours) return t('Còn {0} giờ {1} phút', hours, minutes);
  if (minutes) return t('Còn {0} phút {1} giây', minutes, seconds % 60);
  return t('Còn {0} giây', seconds);
}

/** Bình chọn mà máy chủ còn báo đang mở nhưng đồng hồ máy đã quá hạn: coi như còn chừng này nữa rồi hỏi lại máy chủ. */
const SKEW_MARGIN_MS = 60_000;

/**
 * L30: độ lệch ước lượng giữa đồng hồ máy và máy chủ (ms); giờ máy chủ ≈ Date.now() + kết quả.
 * - `serverTime`: giờ máy chủ gửi kèm phản hồi (nếu có) → chính xác.
 * - `notAfter`: các mốc máy chủ ghi trước lúc trả phản hồi (createdAt…) → giờ máy chủ không sớm hơn.
 * - `openUntil`: hạn của các bình chọn máy chủ còn báo đang mở → giờ máy chủ lúc đó còn sớm hơn các mốc này.
 * Không đủ dữ kiện thì tin đồng hồ máy (0).
 */
export function estimateServerClockOffset({ serverTime, receivedAt, notAfter, openUntil }: {
  serverTime?: number;
  receivedAt: number;
  notAfter: number[];
  openUntil: number[];
}) {
  if (!receivedAt) return 0;
  if (typeof serverTime === 'number' && Number.isFinite(serverTime)) return serverTime - receivedAt;
  const lower = notAfter.length ? Math.max(...notAfter) : -Infinity;
  const upper = openUntil.length ? Math.min(...openUntil) : Infinity;
  // Máy chạy chậm hơn máy chủ: có mốc của máy chủ nằm sau giờ máy.
  if (receivedAt < lower) return lower - receivedAt;
  // Máy chạy nhanh hơn: bình chọn máy chủ còn mở đã quá hạn theo giờ máy.
  if (receivedAt >= upper) {
    const estimate = upper - SKEW_MARGIN_MS > lower ? upper - SKEW_MARGIN_MS : (Math.max(lower, upper - SKEW_MARGIN_MS) + upper) / 2;
    return estimate - receivedAt;
  }
  return 0;
}
