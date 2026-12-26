import { Coins, LoaderCircle, Plus, TriangleAlert } from 'lucide-react'
import { photoIssueMessage } from '../../shared/photo-issue'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { personApi } from '../../services/person-api'
import { OutfitStrip } from './OutfitStrip'
import { PersonImageHistory } from './PersonImageHistory'
import { processPersonImage, validatePersonImage } from '../../services/person-image-processing'
import { selectedItemCount, useFittingRoomStore } from '../../store/useFittingRoomStore'
import type { PersonImageHistoryItem } from '../../types/fitting-room'
import type { CreditStatus } from '../../types/fitting-room'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { t } from '../../i18n'

type FittingDockProps = {
  onGenerate: () => Promise<void>
  onClearResults: () => void
  onReloadResults: () => Promise<void>
  isGenerating: boolean
  creditStatus: CreditStatus | null
  onOpenPlans: () => void
  /** Mở Tủ đồ để chọn món. */
  onChooseGarments: () => void
  /** Nội dung tab "Gợi ý"; bỏ trống khi tính năng gợi ý đang tắt (khi đó không có hàng tab). */
  recommendation?: ReactNode
  showRecommendation?: boolean
  onShowRecommendation?: (show: boolean) => void
}

export type FittingDockHandle = {
  chooseImage: () => void
}

/** Nút trong khung, bấm thì mở khung nhỏ phía trên (màn hẹp: phía dưới); bấm ra ngoài hoặc Esc thì đóng. */
function DockPopover({ label, trigger, triggerClass, panelClass, children }: { label: string; trigger: ReactNode; triggerClass: string; panelClass: string; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    // Hộp xác nhận hay ảnh phóng to mở từ khung này nằm ngoài nó: đang mở thì chưa đóng khung.
    const modalOpen = () => document.querySelector('[aria-modal="true"]') !== null
    const onDown = (event: PointerEvent) => { if (!modalOpen() && !root.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || modalOpen()) return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return (
    <div ref={root} className="relative shrink-0">
      <button ref={button} type="button" aria-label={label} aria-expanded={open} title={label} onClick={() => setOpen((value) => !value)} className={triggerClass}>{trigger}</button>
      {open && <div role="group" aria-label={label} className={'absolute top-full z-30 mt-2 rounded-[22px] border border-black/[0.08] bg-panel p-4 shadow-[0_24px_60px_rgba(23,33,29,0.2)] dark:border-white/10 lg:bottom-full lg:top-auto lg:mb-3 lg:mt-0 ' + panelClass}>{children}</div>}
    </div>
  )
}

export const FittingDock = forwardRef<FittingDockHandle, FittingDockProps>(function FittingDock(
  { onGenerate, onClearResults, onReloadResults, isGenerating, creditStatus, onOpenPlans, onChooseGarments, recommendation, showRecommendation = false, onShowRecommendation },
  ref,
) {
  const [history, setHistory] = useState<PersonImageHistoryItem[]>([])
  const [historyBusyId, setHistoryBusyId] = useState<string | null>(null)
  const [pendingHistoryDelete, setPendingHistoryDelete] = useState<PersonImageHistoryItem | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [processingLabel, setProcessingLabel] = useState(t('Đang xử lý ảnh…'))
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const outfit = useFittingRoomStore((state) => state.outfit)
  const selectionLimit = useFittingRoomStore((state) => state.selectionLimit)
  const personImage = useFittingRoomStore((state) => state.personImage)
  const isLoadingWorkspace = useFittingRoomStore((state) => state.isLoadingGarments)
  const privacyConsent = useFittingRoomStore((state) => state.privacyConsent)
  const preservePoseFront = useFittingRoomStore((state) => state.preservePoseFront)
  const preservePoseBack = useFittingRoomStore((state) => state.preservePoseBack)
  const setPersonImage = useFittingRoomStore((state) => state.setPersonImage)
  const setPrivacyConsent = useFittingRoomStore((state) => state.setPrivacyConsent)
  const setPreservePoseFront = useFittingRoomStore((state) => state.setPreservePoseFront)
  const setPreservePoseBack = useFittingRoomStore((state) => state.setPreservePoseBack)
  const clearUserData = useFittingRoomStore((state) => state.clearUserData)
  const kocSelected = useFittingRoomStore((state) => state.kocSelected)
  const sampleLook = useFittingRoomStore((state) => state.sampleLook)
  const selectedCount = selectedItemCount({ outfit, kocSelected, sampleLook })
  const hasCredits = creditStatus === null || creditStatus.unlimited || (creditStatus.remaining ?? 0) > 0
  const photoIssue = photoIssueMessage(personImage?.warnings)
  const canGenerate = Boolean(personImage && privacyConsent && selectedCount > 0 && hasCredits)

  useImperativeHandle(ref, () => ({
    chooseImage: () => inputRef.current?.click(),
  }), [])

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await personApi.listHistory())
    } catch {
      // Lịch sử chỉ là tiện ích: không tải được thì ẩn đi, không chặn việc thử đồ.
      setHistory([])
    }
  }, [])

  // Tải lại mỗi khi ảnh đang dùng đổi (tải ảnh mới, chọn lại ảnh cũ, gỡ ảnh). Chờ App tải xong ảnh
  // hiện tại, không thì mở thẳng trang Phòng thử sẽ gọi hai lần (lúc chưa có ảnh và lúc ảnh vừa về).
  useEffect(() => {
    if (isLoadingWorkspace) return
    void refreshHistory()
  }, [isLoadingWorkspace, personImage?.imageUrl, refreshHistory])

  const selectFromHistory = async (item: PersonImageHistoryItem) => {
    setHistoryBusyId(item.id)
    setError(null)
    setNotice(null)
    try {
      const saved = await personApi.activate(item.id)
      setPersonImage(saved)
      await onReloadResults()
    } catch (selectError) {
      setError(selectError instanceof Error ? selectError.message : t('Không thể dùng lại ảnh này.'))
    } finally {
      setHistoryBusyId(null)
    }
  }

  const deleteFromHistory = async () => {
    const item = pendingHistoryDelete
    if (!item) return
    setHistoryBusyId(item.id)
    setError(null)
    try {
      setHistory(await personApi.deleteFromHistory(item.id))
      setNotice(t('Đã xoá ảnh khỏi lịch sử.'))
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Không thể xoá ảnh.'))
    } finally {
      setHistoryBusyId(null)
      setPendingHistoryDelete(null)
    }
  }

  const uploadPersonImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!file) return
    const validationError = validatePersonImage(file)
    if (validationError) {
      setError(validationError)
      return
    }

    setError(null)
    setNotice(null)
    setIsProcessing(true)
    setProcessingLabel(t('Đang resize ảnh…'))
    try {
      const processed = await processPersonImage(file)
      setProcessingLabel(t('Đang tải ảnh lên…'))
      const saved = await personApi.upload(processed)
      setPersonImage(saved)
      onClearResults()
      setNotice(t('Ảnh đã sẵn sàng để thử đồ.'))
      void personApi.getChecked().then((checked) => {
        // Ghi thẳng vào store: setPersonImage sẽ bỏ ô xác nhận quyền riêng tư người dùng vừa tích.
        if (checked?.warnings.length && useFittingRoomStore.getState().personImage?.imageUrl === checked.imageUrl) {
          useFittingRoomStore.setState({ personImage: checked })
        }
      }).catch(() => undefined)
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : t('Không thể xử lý ảnh.'))
    } finally {
      setIsProcessing(false)
      setProcessingLabel(t('Đang xử lý ảnh…'))
    }
  }

  const deletePersonImage = async () => {
    setIsDeleting(true)
    setError(null)
    try {
      await personApi.deletePersonImage()
      clearUserData()
      setNotice(t('Đã gỡ ảnh toàn thân. Các outfit và kết quả đã tạo vẫn được giữ lại.'))
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : t('Không thể xoá dữ liệu.'))
    } finally {
      setIsDeleting(false)
      setIsDeleteConfirmOpen(false)
    }
  }

  const blockedReason = isGenerating ? ''
    : !hasCredits ? t('Cần đăng ký thêm để tiếp tục tạo ảnh.')
    : !personImage ? t('Cần tải ảnh toàn thân trước.')
    : selectedCount === 0 ? t('Cần chọn ít nhất 1 món đồ trong tủ đồ.')
    : !privacyConsent ? t('Cần tích chọn xác nhận quyền riêng tư.')
    : ''
  const personBusy = isProcessing || isDeleting
  const showRecommend = Boolean(recommendation) && showRecommendation

  return (
    <section id="fitting-setup" aria-label={t('Chuẩn bị ảnh thử đồ')} className="flex scroll-mt-24 flex-col rounded-[28px] border border-black/[0.08] bg-panel shadow-[0_16px_40px_rgba(23,33,29,0.1)] dark:border-white/10 lg:h-full lg:min-h-0">
      {recommendation && (
        <div role="group" aria-label={t('Phòng thử')} className="grid shrink-0 grid-cols-2 border-b border-black/[0.08] dark:border-white/10">
          {([[false, t('Thử đồ')], [true, t('Gợi ý')]] as const).map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={showRecommend === value}
              onClick={() => onShowRecommendation?.(value)}
              className={'relative min-h-[48px] text-sm font-bold transition first:rounded-tl-[28px] last:rounded-tr-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sage-500 ' + (showRecommend === value ? 'text-ink after:absolute after:inset-x-6 after:-bottom-px after:h-0.5 after:rounded-full after:bg-ink' : 'text-ink/60 hover:text-ink')}
            >{label}</button>
          ))}
        </div>
      )}
      {showRecommend && recommendation}
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(event) => void uploadPersonImage(event)} />

      {(error || notice || photoIssue || !hasCredits) && (
        <div className="shrink-0 space-y-1.5 px-4 pt-3 text-xs leading-5">
          {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-red-700">{error}</p>}
          {photoIssue && (
            <p role="status" className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" aria-hidden="true" />{t(photoIssue)}
            </p>
          )}
          {!hasCredits && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-amber-50 px-3 py-2 text-amber-900">
              <Coins size={14} className="shrink-0" aria-hidden="true" />
              <span className="font-bold">{t('Bạn đã dùng hết lượt tạo ảnh')}</span>
              <button type="button" onClick={onOpenPlans} className="font-bold underline underline-offset-2">{t('Xem các gói đăng ký')}</button>
            </div>
          )}
          {notice && !error && <p role="status" className="px-1 text-ink/70">{notice}</p>}
        </div>
      )}

      {!showRecommend && (
      <>
      <div className="flex shrink-0 items-center gap-3 border-b border-black/[0.08] px-4 py-3 dark:border-white/10">
        <button
          type="button"
          data-guide={personImage ? undefined : 'try-photo'}
          onClick={() => inputRef.current?.click()}
          disabled={personBusy}
          aria-label={isProcessing ? processingLabel : personImage ? t('Đổi ảnh') : t('Tải ảnh toàn thân')}
          title={t('Sử dụng ảnh toàn thân, rõ người và đủ sáng.')}
          className="grid h-[84px] w-[68px] shrink-0 place-items-center rounded-2xl border-2 border-dashed border-black/15 text-ink/60 transition hover:border-black/35 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 disabled:cursor-wait dark:border-white/20"
        >
          {isProcessing ? <LoaderCircle size={22} className="animate-spin" aria-hidden="true" /> : <Plus size={22} aria-hidden="true" />}
        </button>
        <span className="h-[84px] w-px shrink-0 bg-black/[0.09] dark:bg-white/10" aria-hidden="true" />
        {personImage || history.length > 0 ? (
          <PersonImageHistory
            items={history}
            current={personImage}
            busyId={historyBusyId}
            disabled={Boolean(historyBusyId) || personBusy || isGenerating}
            onSelect={(item) => void selectFromHistory(item)}
            onDelete={setPendingHistoryDelete}
            onZoomCurrent={() => setIsPreviewOpen(true)}
            onRemoveCurrent={() => setIsDeleteConfirmOpen(true)}
          />
        ) : (
          <p className="text-sm font-semibold text-ink/65">{isProcessing ? processingLabel : t('Ảnh của bạn')}</p>
        )}
      </div>

      <div className="min-h-0 p-4 lg:flex-1 lg:overflow-y-auto">
        <p className="mb-2.5 text-xs font-bold text-ink">
          {t('Đồ đã chọn')}{' '}
          <span className={'font-semibold ' + (selectedCount > selectionLimit ? 'text-red-700' : 'text-ink/60')}>{selectedCount}/{selectionLimit}</span>
        </p>
        <OutfitStrip onAdd={onChooseGarments} />
      </div>

      <div id="generate-try-on" className="shrink-0 scroll-mt-28 border-t border-black/[0.08] p-4 dark:border-white/10">
        <div className="flex items-stretch gap-2">
          <label data-guide={personImage && !privacyConsent ? 'try-consent' : undefined} className={'flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl border border-black/[0.13] px-3 py-2 text-xs leading-[17px] dark:border-white/15 ' + (personImage ? 'cursor-pointer text-ink/80' : 'cursor-not-allowed text-ink/65')}>
            <input
              type="checkbox"
              checked={privacyConsent}
              onChange={(event) => setPrivacyConsent(event.target.checked)}
              disabled={!personImage}
              className="size-4 shrink-0 rounded border-black/20 text-ink focus:ring-ink"
            />
            <span>{t('Tôi xác nhận đây là ảnh của mình và đồng ý gửi ảnh tới dịch vụ AI để tạo kết quả thử đồ.')}</span>
          </label>
            <DockPopover
              label={t('Tùy chọn ảnh')}
              triggerClass="inline-flex h-full min-h-[48px] items-center whitespace-nowrap rounded-2xl px-4 text-xs font-bold border border-black/[0.13] bg-white text-ink transition hover:border-black/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 dark:border-white/15 dark:bg-white/[0.06]"
              panelClass="right-0 w-max"
              trigger={t('Tùy chọn')}
            >
              <div className="space-y-3">
                {([[t('Giữ dáng trước'), preservePoseFront, setPreservePoseFront], [t('Giữ dáng sau'), preservePoseBack, setPreservePoseBack]] as const).map(([label, checked, onChange]) => (
                  <label key={label} className="flex cursor-pointer select-none items-center gap-2 text-xs font-semibold text-ink">
                    <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="size-4 rounded border-black/20 text-ink focus:ring-ink" />
                    {label}
                  </label>
                ))}
              </div>
            </DockPopover>
        </div>
            <button
              type="button"
              data-guide="try-generate"
              disabled={!canGenerate || isGenerating}
              aria-label={isGenerating ? undefined : t('Tạo ảnh thử đồ')}
              aria-describedby={blockedReason ? 'generate-blocked' : undefined}
              onClick={() => void onGenerate()}
              className="mx-auto mt-3 flex min-h-[52px] w-full max-w-[460px] items-center justify-center gap-2.5 rounded-full bg-[#111114] px-5 text-sm font-bold text-white transition hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-neutral-200"
            >
              {isGenerating && <LoaderCircle size={18} className="animate-spin" aria-hidden="true" />}
              {isGenerating ? t('Đang tạo ảnh…') : t('Tạo')}
              {creditStatus && !creditStatus.unlimited && (creditStatus.remaining ?? 0) > 0 && !isGenerating && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[11px] dark:bg-black/10" title={t('Trừ 1 lượt · còn {0} lượt', creditStatus.remaining ?? 0)} aria-label={t('Trừ 1 lượt · còn {0} lượt', creditStatus.remaining ?? 0)}>
                  <Coins size={11} aria-hidden="true" />{creditStatus.remaining}
                </span>
              )}
            </button>
          {blockedReason && <p id="generate-blocked" className="mt-1.5 text-center text-xs leading-4 text-ink/65">{blockedReason}</p>}
      </div>
      </>
      )}

      {personImage && (
        <ImageLightbox
          open={isPreviewOpen}
          src={personImage.imageUrl}
          alt={t('Phóng to')}
          onClose={() => setIsPreviewOpen(false)}
        />
      )}

      <ConfirmDialog
        open={isDeleteConfirmOpen}
        title={t('Gỡ ảnh toàn thân?')}
        description={t('Chỉ ảnh bạn đã tải lên bị gỡ. Các outfit và kết quả thử đồ đã tạo vẫn được giữ lại.')}
        confirmLabel={t('Gỡ ảnh')}
        cancelLabel={t('Giữ lại')}
        isBusy={isDeleting}
        onCancel={() => setIsDeleteConfirmOpen(false)}
        onConfirm={() => void deletePersonImage()}
      />

      <ConfirmDialog
        open={Boolean(pendingHistoryDelete)}
        title={t('Xoá ảnh khỏi lịch sử?')}
        description={t('Ảnh toàn thân này sẽ bị xoá. Outfit đã lưu từ ảnh này vẫn được giữ trong Bộ đồ của tôi.')}
        confirmLabel={t('Xoá ảnh')}
        cancelLabel={t('Giữ lại')}
        isBusy={Boolean(historyBusyId)}
        onCancel={() => setPendingHistoryDelete(null)}
        onConfirm={() => void deleteFromHistory()}
      />
    </section>
  )
})
