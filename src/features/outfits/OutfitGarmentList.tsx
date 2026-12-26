import type { OutfitKocItem } from '../../../server/koc/types'
import { thumbnailProps } from '../../services/image-url'
import { resolveOutfitGarments } from '../../shared/wardrobe/outfit-garments'
import type { Garment } from '../../types/fitting-room'
import { t } from '../../i18n'

type OutfitGarmentListProps = {
  garmentIds: readonly string[]
  garments: readonly Garment[]
  /** Món tạm từ bài KOC đã dùng khi tạo (ảnh chụp lúc tạo, không nằm trong tủ đồ). */
  kocItems?: readonly OutfitKocItem[]
}

/** Danh sách đồ đã phối trong một outfit đã tạo (ảnh nhỏ + tên), theo thứ tự trên xuống dưới. */
export function OutfitGarmentList({ garmentIds, garments, kocItems = [] }: OutfitGarmentListProps) {
  // Tủ đồ chưa tải xong (hoặc lỗi): chưa đối chiếu được, đừng báo nhầm là món đã xoá.
  const canResolve = garmentIds.length > 0 && garments.length > 0
  if (!canResolve && !kocItems.length) return null
  const { items, missingCount } = canResolve ? resolveOutfitGarments(garmentIds, garments) : { items: [], missingCount: 0 }
  const hasItems = items.length > 0 || kocItems.length > 0
  return (
    <div className="border-t border-black/[0.05] px-4 py-3 sm:px-5">
      {hasItems && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t('Đồ đã phối')}>
          {items.map((garment) => (
            <li
              key={garment.id}
              className="flex max-w-full items-center gap-1.5 rounded-full border border-black/[0.07] bg-[#faf9f6] py-0.5 pl-0.5 pr-2.5 text-[11px] font-semibold text-ink/75"
              title={garment.name}
            >
              <img
                {...thumbnailProps(garment.frontProcessedUrl || garment.frontOriginalUrl, '28px')}
                alt={garment.name}
                loading="lazy"
                decoding="async"
                className="size-7 shrink-0 rounded-full bg-white object-contain"
              />
              <span className="truncate">{garment.name}</span>
            </li>
          ))}
          {kocItems.map((item) => (
            <li
              key={`koc-${item.postId}-${item.position}`}
              className="flex max-w-full items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 py-0.5 pl-0.5 pr-2.5 text-[11px] font-semibold text-ink/75"
              title={item.title}
            >
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt={item.label}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  className="size-7 shrink-0 rounded-full bg-white object-contain"
                />
              ) : (
                <span className="size-7 shrink-0 rounded-full bg-white" aria-hidden="true" />
              )}
              <span className="truncate">{item.label}</span>
              <span className="shrink-0 text-xs font-bold text-amber-800">{t('Từ bài KOC')}</span>
            </li>
          ))}
        </ul>
      )}
      {missingCount > 0 && <p className={`${hasItems ? 'mt-1.5 ' : ''}text-xs text-ink/65`}>{missingCount}{' '}{t('món đã xoá khỏi tủ')}</p>}
    </div>
  )
}
