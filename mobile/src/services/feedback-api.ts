import { apiRequest } from '@/services/api-client';

/**
 * Tín hiệu hành vi để gợi ý học theo gu: bấm "Thử ngay" (applied), "Bộ khác" (skipped), đổi một
 * món (swapped). Lưu bộ và ghi đã mặc do máy chủ tự ghi nhận. Gửi nền, lỗi thì bỏ qua: không bao
 * giờ chặn thao tác của người dùng.
 */
export type OutfitFeedbackKind = 'applied' | 'skipped' | 'swapped';

const MAX_IDS = 8;

export function sendOutfitFeedback(kind: OutfitFeedbackKind, garmentIds: string[], removedId?: string): void {
  const ids = [...new Set(garmentIds)].slice(0, MAX_IDS);
  if (ids.length === 0 || (kind === 'swapped' && (!removedId || !ids.includes(removedId)))) return;
  void apiRequest('/api/outfit-feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(kind === 'swapped' ? { kind, garmentIds: ids, removedId } : { kind, garmentIds: ids }),
  }).catch(() => undefined);
}
