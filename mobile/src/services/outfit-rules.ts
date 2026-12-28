import { t } from '@/i18n';
import type { Garment, GarmentCategory } from '@/types/api';

/** Mở Tủ đồ để chọn đồ phối: các món đang phối và số chỗ món từ bài KOC đã chiếm. */
export type PickRequest = { ids: string[]; reserved: number };

type MaybeCategory = GarmentCategory | null | undefined;

/** Đồ một mảnh chiếm cả ô áo trong lẫn ô quần: chọn bên này thì bỏ bên kia. */
export const conflictsOf = (category: MaybeCategory): GarmentCategory[] =>
  category === 'onepiece' ? ['tops', 'bottoms'] : category === 'tops' || category === 'bottoms' ? ['onepiece'] : [];

export const clashes = (category: MaybeCategory, others: readonly MaybeCategory[]) =>
  conflictsOf(category).some((conflict) => others.includes(conflict));

export const inConflicts = (conflicts: readonly GarmentCategory[], category: MaybeCategory) =>
  Boolean(category && conflicts.includes(category));

export const conflictNotice = (category: MaybeCategory) =>
  category === 'onepiece' ? t('Đồ một mảnh thay cho áo trong và quần đã chọn.') : t('Đã bỏ đồ một mảnh để mặc áo và quần riêng.');

/** Chạm một món ở chế độ chọn đồ để phối: bỏ nếu đang chọn, không thì thêm theo luật ở trên và giới hạn của gói (trừ `reserved` chỗ của món KOC). */
export function togglePick(picked: readonly Garment[], item: Garment, max: number, reserved = 0): { picked: Garment[]; note: string | null; full: boolean } {
  if (picked.some((entry) => entry.id === item.id)) return { picked: picked.filter((entry) => entry.id !== item.id), note: null, full: false };
  const conflicts = conflictsOf(item.category);
  const kept = picked.filter((entry) => !inConflicts(conflicts, entry.category));
  if (kept.length >= max - reserved) return { picked: [...picked], note: t('Tối đa ') + max + t(' món mỗi lần phối') + (reserved > 0 ? t(', tính cả món từ bài KOC.') : '.'), full: true };
  return { picked: [...kept, item], note: kept.length < picked.length ? conflictNotice(item.category) : null, full: false };
}
