import { Plus } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { featureEnabled } from '../../lib/features'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import type { Garment, GarmentCategory } from '../../types/fitting-room'
import { t } from '../../i18n'
import { OutfitExtractForm } from './OutfitExtractForm'
import { SingleGarmentForm } from './SingleGarmentForm'
import { hasOutfitExtractDraft } from './upload-garment/photo-drafts'

type AddGarmentCardProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  activeCategory: GarmentCategory
  /** Số món còn thêm được theo gói. */
  remainingSlots: number
  /** Số món tối đa AI tách từ một ảnh theo gói; 0 = gói không có "Thêm tất cả". */
  extractLimit: number
  /** Khoá bản nháp: đóng khung hay tải lại trang vẫn còn món đang làm dở. */
  userId?: string
  /** Nút phụ xếp dọc dưới dấu + (chỉ màn rộng). */
  tools?: ReactNode
}

/**
 * "Thêm món" ở góc phải Tủ đồ: nút tròn dấu +, bấm thì khung thêm món nổi đè lên danh sách đồ
 * (màn hẹp: nút dài, khung nằm trên danh sách). Mọi bước từ chọn ảnh tới thêm vào tủ đều ở trong khung này.
 */
export function AddGarmentCard({ open, onOpenChange, tools, ...body }: AddGarmentCardProps) {
  const isFull = body.remainingSlots <= 0
  return (
    <section aria-label={t('Thêm món')} className="relative px-4 pb-3 lg:sticky lg:top-[88px] lg:z-30 lg:mr-4 lg:mt-3 lg:min-h-14 lg:w-14 lg:self-start lg:p-0">
      {/* Cùng một nút cho mở và đóng (dấu + xoay thành ×) nên con trỏ bàn phím không bị mất chỗ. */}
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        data-guide={open ? undefined : 'add-open'}
        disabled={isFull && !open}
        aria-expanded={open}
        aria-label={open ? t('Đóng khung thêm món') : t('Thêm món')}
        title={open ? undefined : isFull ? t('Tủ đồ đã đầy') : t('Thêm món')}
        className={'items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-45 ' + (open
          ? 'absolute right-7 top-3 z-10 grid size-9 text-ink/60 hover:bg-black/5 hover:text-ink dark:hover:bg-white/10 lg:right-3'
          : 'flex min-h-[44px] w-full gap-1.5 bg-[#111114] text-sm font-bold text-white shadow-lg hover:bg-black dark:bg-white dark:text-black dark:hover:bg-neutral-200 lg:size-14')}
      >
        <Plus size={open ? 20 : 22} aria-hidden="true" className={'transition-transform duration-200 motion-reduce:transition-none ' + (open ? 'rotate-45' : '')} />
        {!open && <span className="lg:hidden">{isFull ? t('Tủ đồ đã đầy') : t('Thêm món')}</span>}
      </button>
      {!open && tools && <div className="mt-3 hidden flex-col items-center gap-2.5 lg:flex">{tools}</div>}
      {open && (
        <div className="flex flex-col rounded-[24px] border border-black/[0.08] bg-panel lg:absolute lg:right-0 lg:top-0 lg:max-h-[max(480px,calc(100dvh-210px))] lg:w-[340px] lg:shadow-[0_24px_60px_rgba(23,33,29,0.2)]">
          <h3 className="shrink-0 px-5 pb-3 pt-4 font-display text-lg font-bold text-ink">{t('Thêm món')}</h3>
          <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
            <AddGarmentBody key={body.userId} {...body} />
          </div>
        </div>
      )}
    </section>
  )
}

type Mode =
  | { kind: 'single'; category?: GarmentCategory; photo?: File | null; notice?: string }
  | { kind: 'all'; photo?: File | null }

function AddGarmentBody({ activeCategory, remainingSlots, extractLimit, userId }: Omit<AddGarmentCardProps, 'open' | 'onOpenChange' | 'tools'>) {
  const addGarment = useFittingRoomStore((state) => state.addGarment)
  const revealAddedGarments = useFittingRoomStore((state) => state.revealAddedGarments)
  // null: đang xem còn lượt "Thêm tất cả" làm dở không, để mở lại đúng chỗ.
  const [mode, setMode] = useState<Mode | null>(() => (
    userId && featureEnabled('ai_extract') && typeof indexedDB !== 'undefined' ? null : { kind: 'single' }
  ))
  useEffect(() => {
    if (mode || !userId) return
    let active = true
    void hasOutfitExtractDraft(userId)
      .catch(() => false)
      .then((unfinished) => { if (active) setMode({ kind: unfinished ? 'all' : 'single' }) })
    return () => { active = false }
  }, [mode, userId])

  const save = (garments: Garment[]) => {
    garments.forEach(addGarment)
    revealAddedGarments(garments)
  }

  if (!mode) return <div className="min-h-[320px]" aria-busy="true" />
  if (mode.kind === 'all') {
    return (
      <OutfitExtractForm
        userId={userId}
        initialPhoto={mode.photo}
        remainingSlots={remainingSlots}
        planLimit={extractLimit}
        onSaved={save}
        onDone={(count) => setMode({ kind: 'single', notice: t('Đã thêm {0} món vào tủ đồ.', count) })}
        onPickCategory={(category, photo) => setMode({ kind: 'single', category, photo })}
      />
    )
  }
  return (
    <SingleGarmentForm
      userId={userId}
      defaultCategory={activeCategory}
      requestedCategory={mode.category}
      initialPhoto={mode.photo}
      initialNotice={mode.notice}
      isFull={remainingSlots <= 0}
      onAddAll={(photo) => setMode({ kind: 'all', photo })}
      onSaved={(garment) => save([garment])}
    />
  )
}
