import {
  Check,
  ImagePlus,
  LoaderCircle,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { normalizeBlob, type Category } from '../../lib/garment-normalizer'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { validateGarmentImage } from '../../services/background-removal'
import { garmentApi, GarmentRequestError } from '../../services/garment-api'
import { extractPhotoCopy, intakeCopy, wardrobeBatchCopy } from '../../shared/wardrobe/intake-copy'
import { collectWardrobePhotos, wardrobePhotoBatchLimit } from '../../shared/wardrobe/photo-intake'
import { useWebLanguage } from '../../shared/wardrobe/use-web-language'
import type { GarmentTagId, GarmentTypeId } from '../../shared/wardrobe/garment-catalog'
import { GarmentCatalogFields } from './GarmentCatalogFields'
import type { Garment, GarmentAttributes, GarmentCategory } from '../../types/fitting-room'
import { garmentCategoryLabels } from '../../types/fitting-room'
import { wardrobeFile } from './upload-garment/wardrobe-file'
import { GarmentPreviewLightbox } from './upload-garment/GarmentPreviewLightbox'
import { MultiPhotoPicker } from './upload-garment/MultiPhotoPicker'
import { readPhotoDraft, writePhotoDraft, type PhotoDraft } from './upload-garment/photo-drafts'
import { PreviewCard } from './upload-garment/PreviewCard'
import type { GarmentZoomImage } from './upload-garment/types'

type UploadGarmentModalProps = {
  open: boolean
  defaultCategory: GarmentCategory
  userId?: string
  onClose: () => void
  onSaved: (garment: Garment) => void
}

type Side = 'front' | 'back'

const normalizerCategoryMap: Record<GarmentCategory, Category> = {
  tops: 'top',
  outerwear: 'outerwear',
  bottoms: 'bottom',
  // Đồ một mảnh dáng dài: căn khung như áo khoác.
  onepiece: 'outerwear',
  shoes: 'shoes',
  accessories: 'accessory',
}

const categoryExamples: Record<GarmentCategory, string> = {
  tops: 'Ví dụ: Áo cộc trắng',
  outerwear: 'Ví dụ: Áo khoác denim',
  bottoms: 'Ví dụ: Quần jeans xanh',
  onepiece: 'Ví dụ: Váy liền hoa nhí',
  shoes: 'Ví dụ: Sneaker trắng',
  accessories: 'Ví dụ: Túi da nâu',
}

export function UploadGarmentModal({ open, defaultCategory, userId, onClose, onSaved }: UploadGarmentModalProps) {
  const { language } = useWebLanguage()
  const batchCopy = wardrobeBatchCopy[language]
  const photoCopy = intakeCopy[language]
  const draftKey = userId && typeof indexedDB !== 'undefined' ? JSON.stringify([userId, defaultCategory]) : null
  const [draftLoaded, setDraftLoaded] = useState(!draftKey)
  const [storageFailed, setStorageFailed] = useState(false)
  const lastWrite = useRef<Promise<void>>(Promise.resolve())
  const [name, setName] = useState('')
  const [frontFile, setFrontFile] = useState<File | null>(null)
  const [queuedPhotos, setQueuedPhotos] = useState<File[]>([])
  const [queueNotice, setQueueNotice] = useState('')
  const [backFile, setBackFile] = useState<File | null>(null)
  const [frontProcessed, setFrontProcessed] = useState<Blob | null>(null)
  const [backProcessed, setBackProcessed] = useState<Blob | null>(null)
  const [isRemoving, setIsRemoving] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [progress, setProgress] = useState(0)
  const [stepMessage, setStepMessage] = useState<string>('')
  const [isFluxRegenerated, setIsFluxRegenerated] = useState(false)
  // Thuộc tính AI của món vừa tách (gửi kèm khi lưu để bộ máy gợi ý dùng).
  const [aiAttributes, setAiAttributes] = useState<GarmentAttributes | null>(null)
  const [itemType, setItemType] = useState<GarmentTypeId | null | undefined>(undefined)
  const [tags, setTags] = useState<GarmentTagId[] | undefined>(undefined)
  const [zoomImage, setZoomImage] = useState<GarmentZoomImage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const frontInput = useRef<HTMLInputElement>(null)
  const backInput = useRef<HTMLInputElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open || !draftKey) return
    let active = true
    void readPhotoDraft(draftKey).then(draft => {
      if (!active || !draft) return
      setFrontFile(draft.front)
      setBackFile(draft.back)
      setQueuedPhotos(draft.pending)
      setQueueNotice(photoCopy.restored)
    }).catch(() => {
      if (active) setStorageFailed(true)
    }).finally(() => { if (active) setDraftLoaded(true) })
    return () => { active = false }
  }, [draftKey, open, photoCopy.restored])

  const persistPhotos = (draft: PhotoDraft) => {
    if (!draftKey) return Promise.resolve()
    lastWrite.current = lastWrite.current.then(() => writePhotoDraft(draftKey, draft))
      .catch(() => setStorageFailed(true))
    return lastWrite.current
  }

  const frontOriginalUrl = useObjectUrl(frontFile)
  const backOriginalUrl = useObjectUrl(backFile)
  const frontProcessedUrl = useObjectUrl(frontProcessed)
  const backProcessedUrl = useObjectUrl(backProcessed)

  const reset = useCallback(() => {
    setName('')
    setFrontFile(null)
    setBackFile(null)
    setFrontProcessed(null)
    setBackProcessed(null)
    setProgress(0)
    setStepMessage('')
    setIsFluxRegenerated(false)
    setAiAttributes(null)
    setItemType(undefined)
    setTags(undefined)
    setZoomImage(null)
    setError(null)
  }, [])

  const close = useCallback(() => {
    if (isRemoving || isSaving) return
    void lastWrite.current.then(() => {
      reset()
      setQueuedPhotos([])
      setQueueNotice('')
      onClose()
    })
  }, [isRemoving, isSaving, onClose, reset])

  useEffect(() => {
    if (!open) return
    const focusTimer = window.setTimeout(() => nameInput.current?.focus(), 100)
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (zoomImage) {
          setZoomImage(null)
        } else {
          close()
        }
      }
    }
    window.addEventListener('keydown', handleEscape)
    return () => {
      window.clearTimeout(focusTimer)
      window.removeEventListener('keydown', handleEscape)
    }
  }, [close, open, zoomImage])

  if (!open) return null

  const nextPhoto = () => {
    const [photo, ...pending] = queuedPhotos
    reset()
    setQueuedPhotos(pending)
    setQueueNotice('')
    if (photo) setFrontFile(photo)
    return { photo, written: persistPhotos({ front: photo ?? null, back: null, pending }) }
  }

  const addPhotos = (files: File[]) => {
    if (!draftLoaded || isRemoving || isSaving) return
    const { accepted: valid, rejected, overflow } = collectWardrobePhotos(
      files.map(wardrobeFile), queuedPhotos.length + Number(Boolean(frontFile)), file => Boolean(file && !validateGarmentImage(file)),
    )
    const accepted = valid.filter((file): file is File => Boolean(file))
    if (accepted.length) {
      const next = frontFile ?? accepted[0]
      const pending = [...queuedPhotos, ...accepted.slice(frontFile ? 0 : 1)]
      if (!frontFile) {
        setFrontFile(next)
        setError(null)
      }
      setQueuedPhotos(pending)
      void persistPhotos({ front: next, back: backFile, pending })
    }
    setQueueNotice([
      accepted.length ? photoCopy.added(accepted.length) : '',
      rejected ? photoCopy.rejected(rejected) : '',
      overflow ? photoCopy.limit(wardrobePhotoBatchLimit) : '',
    ].filter(Boolean).join(' '))
  }

  const pickFile = (side: Side, event: ChangeEvent<HTMLInputElement>) => {
    const picked = event.target.files?.[0]
    const file = picked ? wardrobeFile(picked) : null
    event.target.value = ''
    if (!picked || !draftLoaded || isRemoving || isSaving) return
    if (!file) { setError(photoCopy.rejected(1)); return }
    const validationError = validateGarmentImage(file)
    if (validationError) {
      setError(validationError)
      return
    }
    setError(null)
    if (side === 'front') {
      setFrontFile(file)
      setFrontProcessed(null)
      setIsFluxRegenerated(false)
      setAiAttributes(null)
    } else {
      setBackFile(file)
      setBackProcessed(null)
    }
    void persistPhotos({
      front: side === 'front' ? file : frontFile, back: side === 'back' ? file : backFile, pending: queuedPhotos,
    })
  }

  const preparePhoto = async (output: 'crop' | 'studio' | 'original') => {
    if (!frontFile || isRemoving || isSaving) return
    setError(null)
    setFrontProcessed(null)
    setAiAttributes(null)
    setIsFluxRegenerated(false)
    setIsRemoving(true)
    setProgress(15)
    try {
      let preview: Blob = frontFile
      if (output !== 'original') {
        const { items } = await garmentApi.aiExtract(frontFile, defaultCategory, {
          single: true, expectedUserId: userId, output, language, itemType: itemType ?? undefined,
        })
        const item = items[0]
        if (!item) {
          setError(batchCopy.notDetected)
          return
        }
        const url = new URL(item.studioImageUrl, window.location.origin)
        url.searchParams.set('proxy', '1')
        const response = await fetch(url)
        if (!response.ok) throw new Error('Photo unavailable')
        preview = await response.blob()
        if (!preview.type.startsWith('image/')) throw new Error('Invalid photo response')
        setAiAttributes(item.attributes ?? null)
        if (!name.trim()) setName(item.name)
        setIsFluxRegenerated(item.isAiGenerated)
      }
      setProgress(75)
      const options = { category: normalizerCategoryMap[defaultCategory], scaleMode: 'fit' as const }
      const normalize = async (blob: Blob) => (await normalizeBlob(blob, options).catch(() => null))?.item ?? blob
      setFrontProcessed(await normalize(preview))
      if (backFile) setBackProcessed(await normalize(backFile))
      setStepMessage(batchCopy.finish)
      setProgress(100)
    } catch (error) {
      setError(error instanceof GarmentRequestError && error.status < 500 && language === 'vi'
        ? error.message : batchCopy.failed)
    } finally {
      setIsRemoving(false)
    }
  }


  const saveGarment = async (event: FormEvent) => {
    event.preventDefault()
    if (!name.trim()) {
      setError('Vui lòng đặt tên cho món đồ.')
      return
    }
    if (!frontFile || !frontProcessed) {
      setError('Cần ảnh mặt trước đã được tách nền.')
      return
    }
    if (backFile && !backProcessed) {
      setError('Ảnh mặt sau chưa được tách nền.')
      return
    }

    setError(null)
    setIsSaving(true)
    try {
      const garment = await garmentApi.create({
        name: name.trim(),
        category: defaultCategory,
        frontOriginal: frontFile,
        frontProcessed,
        backOriginal: backFile,
        backProcessed,
        expectedUserId: userId,
        attributes: aiAttributes,
        itemType,
        tags,
      })
      onSaved(garment)
      const next = nextPhoto()
      await next.written
      if (!next.photo) onClose()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Không thể lưu món đồ.')
    } finally {
      setIsSaving(false)
    }
  }

  const categoryLabel = language === 'vi' ? garmentCategoryLabels[defaultCategory] : extractPhotoCopy[language].categories[defaultCategory]
  const categoryLabelLower = categoryLabel.toLocaleLowerCase('vi-VN')

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-md sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="upload-title"
        className="flex h-[100dvh] max-h-[100dvh] w-full max-w-5xl flex-col overflow-hidden border-0 bg-white/95 shadow-[0_30px_90px_rgba(23,33,29,0.28)] backdrop-blur-2xl sm:h-[840px] sm:max-h-[92dvh] sm:rounded-[36px] sm:border sm:border-white/60"
      >
        <form onSubmit={(event) => void saveGarment(event)} className="flex h-full flex-col overflow-hidden">
          <header className="flex shrink-0 items-center justify-between border-b border-black/[0.055] bg-white/90 px-4 py-3 backdrop-blur-xl sm:px-8 sm:py-5">
            <div className="flex min-w-0 items-center gap-3.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sage-100 text-sage-800 shadow-[inset_0_0_0_1px_rgba(64,86,60,0.08)] sm:size-11">
                <ImagePlus size={20} />
              </span>
              <div className="min-w-0">
                <div className="mb-0.5 flex items-center gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-sage-800">
                    Tủ đồ · {categoryLabel}
                  </span>
                </div>
                <h2 id="upload-title" className="font-display text-xl font-bold leading-tight text-ink sm:text-2xl">
                  Thêm {categoryLabelLower}
                </h2>
                <p className="mt-1 hidden text-xs text-ink/45 sm:block">
                  Ảnh rõ nét, phẳng và đủ sáng sẽ cho kết quả thử đồ studio chân thực nhất.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={close}
              disabled={isRemoving || isSaving}
              className="grid size-10 shrink-0 place-items-center rounded-full border border-black/[0.06] bg-black/[0.02] text-ink/45 transition hover:bg-black/5 hover:text-ink disabled:opacity-30"
              aria-label="Đóng"
            >
              <X size={18} />
            </button>
          </header>

          <div className="grid min-h-0 flex-1 items-stretch gap-4 overflow-y-auto overscroll-contain p-3 pb-6 sm:p-5 lg:grid-cols-[330px_minmax(0,1fr)] lg:gap-6 lg:overflow-hidden">
            {/* Left Column: Form inputs and Action Buttons (LOCKED KHÔNG CHO SCROLL) */}
            <div className="flex h-auto shrink-0 flex-col space-y-3.5 overflow-visible rounded-3xl border border-ink/10 bg-canvas p-4 sm:p-4.5 lg:h-full lg:overflow-hidden">
              <div className="space-y-3">
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label htmlFor="garment-name" className="text-xs font-bold text-ink/75">
                      Tên {categoryLabelLower}
                    </label>
                    <span className="text-[10px] text-ink/35">{name.length}/80</span>
                  </div>
                  <input
                    ref={nameInput}
                    id="garment-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={80}
                    placeholder={categoryExamples[defaultCategory]}
                    className="w-full rounded-xl border border-black/10 bg-white px-3.5 py-2 text-xs outline-none transition placeholder:text-ink/25 focus:border-sage-500 focus:ring-4 focus:ring-sage-100"
                  />
                </div>

                <div className="space-y-2">
                  <input
                    ref={frontInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => pickFile('front', event)}
                  />
                  <input
                    ref={backInput}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(event) => pickFile('back', event)}
                  />
                  <p className="text-xs font-bold text-ink/75">Ảnh sản phẩm hoặc ảnh phối đồ</p>
                  <button
                    type="button"
                    onClick={() => frontInput.current?.click()}
                    className={
                      'flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100 ' +
                      (frontFile
                        ? 'border-sage-400 bg-sage-50/70'
                        : 'border-black/10 bg-white hover:border-black/25')
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2.5 text-xs font-semibold text-ink">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-sage-100 text-sage-700">
                        {frontFile ? <Check size={15} /> : <Upload size={14} />}
                      </span>
                      <span>
                        Mặt trước / Ảnh phối <span className="text-coral">*</span>
                        <span className="mt-0.5 block max-w-[145px] truncate text-[9px] font-normal text-ink/40">
                          {frontFile?.name ?? 'JPG, PNG hoặc WebP'}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-sage-700">
                      {frontFile ? 'Đổi ảnh' : 'Chọn ảnh'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => backInput.current?.click()}
                    className={
                      'flex w-full items-center justify-between rounded-xl border p-2.5 text-left transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-sage-100 ' +
                      (backFile
                        ? 'border-sage-400 bg-sage-50/70'
                        : 'border-black/10 bg-white hover:border-black/25')
                    }
                  >
                    <span className="flex min-w-0 items-center gap-2.5 text-xs font-semibold text-ink">
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-black/[0.04] text-ink/55">
                        {backFile ? <Check size={15} /> : <Upload size={14} />}
                      </span>
                      <span>
                        Mặt sau
                        <span className="mt-0.5 block max-w-[145px] truncate text-[9px] font-normal text-ink/40">
                          {backFile?.name ?? 'Không bắt buộc'}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-[10px] font-semibold text-sage-700">
                      {backFile ? 'Đổi ảnh' : 'Chọn ảnh'}
                    </span>
                  </button>
                </div>
              </div>

              <div className="min-h-0 space-y-3 overflow-y-auto pt-2">
                {frontFile && <GarmentCatalogFields category={defaultCategory} itemType={itemType === undefined ? aiAttributes?.itemType ?? null : itemType}
                  tags={tags ?? aiAttributes?.tags ?? []} onType={setItemType} onTags={setTags} language={language} />}
                {/* Nút Tách nền */}
                <button
                  type="button"
                  onClick={() => void preparePhoto('crop')}
                  disabled={!frontFile || isRemoving || isSaving}
                  className={
                    'group relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-2xl px-4 py-3 text-xs font-bold text-white transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-violet-200 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none ' +
                    (isRemoving
                      ? 'bg-gradient-to-r from-violet-600 via-indigo-600 to-violet-600 shadow-md cursor-wait before:absolute before:inset-0 before:-translate-x-full before:animate-[shimmer_1.8s_infinite] before:bg-gradient-to-r before:from-transparent before:via-white/20 before:to-transparent'
                      : 'bg-gradient-to-r from-violet-600 to-indigo-600 shadow-[0_8px_20px_rgba(99,102,241,0.22)] hover:opacity-95 hover:shadow-[0_10px_24px_rgba(99,102,241,0.32)]')
                  }
                >
                  {isRemoving ? (
                    <div className="flex items-center gap-2.5">
                      <span className="flex items-center gap-1">
                        <span className="size-1.5 rounded-full bg-white animate-bounce [animation-delay:-0.3s]" />
                        <span className="size-1.5 rounded-full bg-white animate-bounce [animation-delay:-0.15s]" />
                        <span className="size-1.5 rounded-full bg-white animate-bounce" />
                      </span>
                      <span className="tracking-wide">Đang tách nền…</span>
                    </div>
                  ) : (
                    <>
                      <Sparkles size={16} />
                      <span>{batchCopy.extract}</span>
                    </>
                  )}
                </button>
                <div className="mt-1 flex flex-wrap gap-x-4">
                  <button type="button" disabled={!frontFile || isRemoving || isSaving}
                    onClick={() => void preparePhoto('original')} className="min-h-11 text-xs font-semibold text-ink underline disabled:opacity-40">
                    {batchCopy.useOriginal}
                  </button>
                  <button type="button" disabled={!frontFile || isRemoving || isSaving} title={batchCopy.studioHint}
                    onClick={() => void preparePhoto('studio')} className="min-h-11 text-xs font-semibold text-ink underline disabled:opacity-40">
                    {batchCopy.studio}
                  </button>
                </div>
              </div>
            </div>

            {/* Right Column: 4 preview cards filling the entire right frame (CHỈ SCROLL CỘT NÀY) */}
            <div className="flex h-auto min-w-0 flex-col space-y-4 overflow-visible pr-0 lg:h-full lg:overflow-y-auto lg:pr-1 scrollbar-thin">
              <MultiPhotoPicker
                disabled={!draftLoaded || isRemoving || isSaving}
                current={Boolean(frontFile || backFile)}
                pending={queuedPhotos}
                notice={[queueNotice, storageFailed ? photoCopy.cacheFailed : ''].filter(Boolean).join(' ')}
                language={language}
                restore={Boolean(draftKey) && !storageFailed}
                onFiles={addPhotos}
                onSkip={() => { nextPhoto() }}
                onClear={() => {
                  reset()
                  setQueuedPhotos([])
                  setQueueNotice('')
                  void persistPhotos({ front: null, back: null, pending: [] })
                }}
              />
              <div className="grid min-h-0 flex-1 grid-cols-2 gap-3 sm:min-h-[360px] sm:gap-4">
                <PreviewCard
                  label="Trước · Gốc"
                  url={frontOriginalUrl}
                  emptyText="Chưa có ảnh"
                  onZoom={() => frontOriginalUrl && setZoomImage({ url: frontOriginalUrl, title: 'Trước · Gốc' })}
                />
                <PreviewCard
                  label="Trước · Đã tách"
                  url={frontProcessedUrl}
                  emptyText={batchCopy.preview}
                  onZoom={() => frontProcessedUrl && setZoomImage({ url: frontProcessedUrl, title: 'Trước · Đã tách' })}
                />
                <PreviewCard
                  label="Sau · Gốc"
                  url={backOriginalUrl}
                  emptyText="Không bắt buộc"
                  onZoom={() => backOriginalUrl && setZoomImage({ url: backOriginalUrl, title: 'Sau · Gốc' })}
                />
                <PreviewCard
                  label="Sau · Đã tách"
                  url={backProcessedUrl}
                  emptyText="Không bắt buộc"
                  onZoom={() => backProcessedUrl && setZoomImage({ url: backProcessedUrl, title: 'Sau · Đã tách' })}
                />
              </div>

              {error && (
                <div
                  className="rounded-2xl border border-red-100 bg-red-50 px-4 py-3 text-xs leading-5 text-red-700"
                  role="alert"
                >
                  {error}
                </div>
              )}
            </div>
          </div>

          <footer className="flex shrink-0 items-center justify-between gap-3 border-t border-black/[0.055] bg-white/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-xl sm:px-8 sm:py-4">
            <p className="hidden text-xs text-ink/40 sm:block">
              Ảnh đã tách nền sẽ được dùng để phối vào cơ thể ở phòng thử đồ.
            </p>
            <div className="ml-auto flex w-full items-center gap-2 sm:w-auto sm:gap-3">
              <button
                type="button"
                onClick={close}
                disabled={isRemoving || isSaving}
                className="flex-1 rounded-full px-5 py-3 text-xs font-bold text-ink/60 transition hover:bg-black/5 hover:text-ink sm:flex-none sm:py-2.5"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={!frontProcessed || isRemoving || isSaving}
                className="flex min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-ink px-5 py-3 text-xs font-bold text-white shadow-[0_10px_24px_rgba(23,33,29,0.18)] transition hover:-translate-y-0.5 hover:bg-sage-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:translate-y-0 sm:min-w-36 sm:flex-none sm:px-6"
              >
                {isSaving && <LoaderCircle size={15} className="animate-spin" />}
                <span>{isSaving ? 'Đang lưu' : `Lưu ${categoryLabelLower}`}</span>
              </button>
            </div>
          </footer>
        </form>
      </section>

      {zoomImage && (
        <GarmentPreviewLightbox
          image={zoomImage}
          garmentName={name}
          categoryLabel={categoryLabel}
          onClose={() => setZoomImage(null)}
        />
      )}
    </div>
  )
}
