import { Plus, X } from 'lucide-react'
import { thumbnailUrl } from '../../services/image-url'
import { sampleLookImagePath } from '../../shared/sample-closet/catalog'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import type { Garment } from '../../types/fitting-room'
import { t } from '../../i18n'

type OutfitStripProps = {
  /** Mở Tủ đồ để chọn thêm món. */
  onAdd: () => void
}

/** Lưới "Đồ đã chọn" trong khung trái Phòng thử: đồ trong tủ, món từ bài KOC và bộ phối sẵn. */
export function OutfitStrip({ onAdd }: OutfitStripProps) {
  const garments = useFittingRoomStore((state) => state.garments)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const selectGarment = useFittingRoomStore((state) => state.selectGarment)
  const kocTray = useFittingRoomStore((state) => state.kocTray)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const toggleKocItem = useFittingRoomStore((state) => state.toggleKocItem)
  const sampleLook = useFittingRoomStore((state) => state.sampleLook)
  const setSampleLook = useFittingRoomStore((state) => state.setSampleLook)
  const selected = [outfit.tops, outfit.outerwear, outfit.bottoms, outfit.onepiece, outfit.shoes, ...outfit.accessories]
    .map((id) => garments.find((garment) => garment.id === id))
    .filter((garment): garment is Garment => garment !== undefined)
  const kocItems = kocTray ? kocTray.items.filter((item) => kocSelected.includes(item.position)) : []

  return (
    <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-[repeat(auto-fill,minmax(112px,1fr))]">
      {sampleLook && (
        <OutfitSlot name={t('Bộ phối sẵn')} source={t('Từ Tủ đồ mẫu')} imageUrl={sampleLookImagePath(sampleLook)} onRemove={() => setSampleLook(null)} />
      )}
      {selected.map((garment) => (
        <OutfitSlot key={garment.id} name={garment.name} imageUrl={thumbnailUrl(garment.frontProcessedUrl, 320)} onRemove={() => selectGarment(garment.category, garment.id)} />
      ))}
      {kocItems.map((item) => (
        <OutfitSlot key={`koc-${item.position}`} name={item.label} source={t('Từ bài KOC')} imageUrl={item.product.imageUrl} onRemove={() => toggleKocItem(item.position)} />
      ))}
      <button
        type="button"
        onClick={onAdd}
        aria-label={t('Chọn đồ')}
        title={t('Chọn đồ')}
        className="grid aspect-[4/5] w-full place-items-center rounded-2xl border-2 border-dashed border-black/15 text-ink/60 transition hover:border-black/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sage-500 dark:border-white/20"
      >
        <Plus size={24} aria-hidden="true" />
      </button>
    </div>
  )
}

function OutfitSlot({ name, source, imageUrl, onRemove }: { name: string; source?: string; imageUrl: string; onRemove: () => void }) {
  return (
    <div title={source ? `${name} · ${source}` : name} className="relative aspect-[4/5] w-full overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-white/[0.06]">
      <img src={imageUrl} alt={name} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="size-full object-contain p-2" />
      <button
        type="button"
        onClick={onRemove}
        aria-label={t('Bỏ {0} khỏi bộ đồ', name)}
        title={t('Bỏ món này')}
        className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-[#111114]/80 text-white transition hover:bg-red-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
      >
        <X size={12} aria-hidden="true" />
      </button>
    </div>
  )
}
