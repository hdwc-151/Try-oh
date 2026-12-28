import { ApiError, apiRequest } from './api-client';
import type { CreditStatus, KocRemixRef, TryOnResult } from '@/types/api';
import { t, tServer } from '@/i18n';
import { waitForGenerationReceipt, type PendingGeneration } from '../../../src/shared/pending-generation';

/**
 * `garmentIds` có thể rỗng khi có `kocItems`; tổng hai danh sách từ 1 đến giới hạn món của gói.
 * `kocItems`: món tạm từ một bài KOC (không vào tủ đồ). `creditInspiration`: ghi tên KOC khi chia sẻ (mặc định true).
 */
export type GenerationBody = {
  garmentIds: string[];
  privacyConfirmed: boolean;
  preservePose: boolean;
  kocItems?: KocRemixRef[];
  creditInspiration?: boolean;
  /** "Bộ phối sẵn" của Tủ đồ mẫu (ảnh cả bộ), mặc riêng không kèm món khác. */
  sampleLookId?: string;
};
type GenerationResult = TryOnResult & { credits: CreditStatus; outfitSaved?: boolean };
const receipts = new Map<string, { key: string; request?: Promise<GenerationResult> }>();
type GenerationReceipt = { status: number | null; body?: GenerationResult & { message?: string; code?: string } };

async function readGenerationReceipt(key: string) {
  for (const delay of [2_000, 6_000, 12_000, 20_000]) {
    await new Promise(resolve => setTimeout(resolve, delay));
    const receipt = await apiRequest<GenerationReceipt>('/api/generations/receipt', {
      headers: { 'Idempotency-Key': key }, timeoutMs: 5_000,
    }).catch(() => null);
    if (receipt && Number.isInteger(receipt.status) && receipt.body) return receipt;
  }
  return null;
}

const unconfirmedError = () =>
  new ApiError(t('Chưa xác nhận được kết quả. Hãy kiểm tra mục Outfit hoặc thử lại cùng lựa chọn.'), 0, 'generation_unconfirmed');

/** Chờ tiếp kết quả của lượt đang tạo từ trước khi app bị tắt; không gửi yêu cầu tạo mới nên không trừ thêm lượt. */
export async function resumeTryOn(pending: PendingGeneration): Promise<GenerationResult> {
  const receipt = await waitForGenerationReceipt(pending.startedAt, async () => {
    try {
      const value = await apiRequest<GenerationReceipt>('/api/generations/receipt', {
        headers: { 'Idempotency-Key': pending.key }, timeoutMs: 10_000,
      });
      return value.status !== null && value.body ? value : 'pending' as const;
    } catch (error) {
      return error instanceof ApiError && [400, 401, 403, 404].includes(error.status) ? 'missing' as const : 'pending' as const;
    }
  });
  if (receipt?.status == null || !receipt.body) throw unconfirmedError();
  if (receipt.status >= 300) throw new ApiError(tServer(receipt.body.message) ?? t('Không thể tạo ảnh.'), receipt.status, receipt.body.code);
  return receipt.body;
}

/** Stable only for a retry of the same intent, never a cross-user image cache. */
export async function generateTryOn(
  angle: 'front' | 'back',
  body: GenerationBody,
  context: { userId: string; personImage: string; frontReference: string },
  onStart?: (key: string, startedAt: number) => void,
): Promise<GenerationResult> {
  const fingerprint = JSON.stringify([context, angle, body]);
  let receipt = receipts.get(fingerprint);
  if (receipt?.request) return receipt.request;
  if (!receipt) {
    receipt = { key: 'mobile-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) };
    receipts.set(fingerprint, receipt);
  }
  const entry = receipt;
  onStart?.(entry.key, Date.now());
  const run = async () => {
    try {
      const result = await apiRequest<GenerationResult>('/api/generations/angles/' + angle, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': entry.key },
        body: JSON.stringify(body),
      });
      receipts.delete(fingerprint);
      return result;
    } catch (error) {
      // Lỗi chắc chắn (4xx, hoặc admin đang tắt tính năng: 503 feature_disabled, máy chủ chặn trước khi nhận
      // yêu cầu nên không có biên nhận): báo ngay, không chờ đọc biên nhận gần 40 giây.
      const definitive = error instanceof ApiError
        && ((error.status > 0 && error.status < 500 && error.code !== 'generation_in_progress') || error.code === 'feature_disabled');
      if (definitive) {
        receipts.delete(fingerprint);
        throw error;
      }
      const recovered = await readGenerationReceipt(entry.key);
      if (recovered?.status == null || !recovered.body) {
        throw unconfirmedError();
      }
      receipts.delete(fingerprint);
      if (recovered.status >= 300) throw new ApiError(recovered.body.message ?? t('Không thể tạo ảnh.'), recovered.status, recovered.body.code);
      return recovered.body;
    }
  };
  entry.request = run();
  try { return await entry.request; }
  finally { entry.request = undefined; }
}

/** Bật/tắt ghi tên KOC (nguồn cảm hứng) khi chia sẻ bộ đồ. Chỉ chủ bộ đồ; 404 khi bộ không phối từ bài KOC. */
export const setOutfitInspirationCredit = (outfitId: string, credit: boolean) =>
  apiRequest<{ credit: boolean }>('/api/generations/outfits/' + encodeURIComponent(outfitId) + '/inspiration', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credit }),
  });
