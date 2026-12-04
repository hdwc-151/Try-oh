import { CheckCircle2, ImagePlus, Loader2, Shirt, Sparkles, Upload, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createPortal } from 'react-dom'
import { garmentApi } from '../../services/garment-api'
import { thumbnailProps } from '../../services/image-url'
import { useObjectUrl } from '../../shared/hooks/useObjectUrl'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { garmentCategoryLabels, type Garment } from '../../types/fitting-room'

type OutfitExtractModalProps = {
  onClose: () => void
  /** Số món tối đa còn lưu được theo gói (AI tách tối đa 5 món mỗi ảnh). */
  remainingSlots: number
}

type ExtractResult = {
  garments: Garment[]
  failed: Array<{ name: string; reason: 'moderated' | 'failed' | 'not_detected' }>
}

const MAX_EXTRACT_ITEMS = 5
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/**
 * Tách đồ từ ảnh outfit: tải một ảnh bộ đang mặc, AI nhận ra từng món (áo, quần, giày, phụ kiện…),
 * tạo ảnh sản phẩm và lưu thẳng vào tủ. Khác hộp "Thêm món đồ" (chỉ tách 1 món theo loại).
 */
export function OutfitExtractModal({ onClose, remainingSlots }: OutfitExtractModalProps) {
  const addGarment = useFittingRoomStore((state) => state.addGarment)
  const [file, setFile] = useState<File | null>(null)
  const [isExtracting, setIsExtracting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<ExtractResult | null>(null)
  const previewUrl = useObjectUrl(file)
  const inputRef = useRef<HTMLInputElement>(null)
  const maxItems = Math.max(0, Math.min(MAX_EXTRACT_ITEMS, remainingSlots))

  const close = () => {
    if (!isExtracting) onClose()
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isExtracting) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isExtracting, onClose])

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] ?? null
    event.target.value = ''
    if (!next) return
    if (!ACCEPTED_TYPES.includes(next.type)) {
      setError('Chỉ nhận ảnh JPG, PNG hoặc WebP.')
      return
    }
    if (next.size > 10 * 1024 * 1024) {
      setError('Ảnh phải nhỏ hơn hoặc bằng 10MB.')
      return
    }
    setError(null)
    setResult(null)
    setFile(next)
  }

  const extract = async () => {
    if (!file || isExtracting) return
    setIsExtracting(true)
    setError(null)
    try {
      const response = await garmentApi.aiExtract(file, 'tops', { persist: true })
      const saved = response.garments ?? []
      garmentApi.clearCache()
      saved.forEach(addGarment)
      setResult({ garments: saved, failed: response.failed ?? [] })
    } catch (extractError) {
      setError(extractError instanceof Error ? extractError.message : 'Không thể tách đồ từ ảnh này.')
    } finally {
      setIsExtracting(false)
    }
  }

  const startOver = () => {
    setFile(null)
    setResult(null)
    setError(null)
  }

  // Portal ra body: render trong khung Tủ đồ thì header (sticky z-40) nằm đè lên lớp phủ.
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-md sm:items-center sm:p-6"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && close()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="outfit-extract-title"
        className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-white shadow-[0_30px_90px_rgba(23,33,29,0.28)] sm:max-h-[92dvh] sm:rounded-[32px]"
      >
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-black/[0.06] px-5 py-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-sage-100 text-sage-800">
              <Sparkles size={19} />
            </span>
            <div className="min-w-0">
              <h2 id="outfit-extract-title" className="font-display text-xl font-bold leading-tight text-ink">Tách đồ từ outfit</h2>
              <p className="mt-0.5 text-xs text-ink/50">Tải ảnh bộ bạn đang mặc, AI tách từng món (tối đa {maxItems}) vào tủ.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={close}
            disabled={isExtracting}
            className="grid size-10 shrink-0 place-items-center rounded-full border border-black/[0.06] text-ink/45 transition hover:bg-black/5 hover:text-ink disabled:opacity-30"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 sm:p-7">
          <input ref={inputRef} type="file" accept={ACCEPTED_TYPES.join(',')} className="sr-only" onChange={pickFile} />

          {!result && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isExtracting}
              className="relative grid w-full place-items-center overflow-hidden rounded-3xl border-2 border-dashed border-black/10 bg-[#faf9f6] transition hover:border-black/25 disabled:cursor-wait"
              style={{ minHeight: 280 }}
            >
              {previewUrl
                ? <img src={previewUrl} alt="Ảnh outfit đã chọn" className="max-h-[420px] w-full object-contain" />
                : (
                  <span className="flex flex-col items-center gap-2 px-6 py-10 text-center">
                    <ImagePlus size={30} className="text-sage-800" />
                    <span className="text-sm font-bold text-ink">Chọn ảnh outfit</span>
                    <span className="text-xs text-ink/50">Ảnh rõ người, đủ sáng, thấy hết bộ đồ sẽ tách chính xác hơn.</span>
                  </span>
                )}
              {isExtracting && (
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/80 backdrop-blur-sm">
                  <Loader2 size={26} className="animate-spin text-sage-800" />
                  <span className="text-sm font-bold text-ink">Đang tách đồ bằng AI…</span>
                  <span className="text-xs text-ink/55">Có thể mất 1–2 phút, đừng đóng cửa sổ này.</span>
                </span>
              )}
            </button>
          )}

          {result && (
            <div className="space-y-3">
              <p className="flex items-center gap-2 text-sm font-bold text-ink">
                <CheckCircle2 size={18} className="text-sage-700" />
                {result.garments.length === 0 ? 'Chưa thêm được món nào.' : `Đã thêm ${result.garments.length} món vào tủ đồ.`}
              </p>
              {result.garments.length > 0 && (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {result.garments.map((garment) => (
                    <li key={garment.id} className="rounded-2xl border border-black/[0.06] bg-[#faf9f6] p-2">
                      <img
                        {...thumbnailProps(garment.frontProcessedUrl || garment.frontOriginalUrl)}
                        alt={garment.name}
                        className="aspect-square w-full rounded-xl bg-white object-contain"
                      />
                      <p className="mt-1.5 truncate text-xs font-bold text-ink">{garment.name}</p>
                      <p className="text-[11px] text-ink/50">{garmentCategoryLabels[garment.category]}</p>
                    </li>
                  ))}
                </ul>
              )}
              {result.failed.some((item) => item.reason === 'not_detected') ? (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
                  AI chưa nhận ra món đồ nào trong ảnh, lượt đã được hoàn lại. Thử ảnh rõ hơn, thấy hết bộ đồ, hoặc dùng nút “Thêm” theo loại.
                </p>
              ) : result.failed.length > 0 && (
                <p className="rounded-2xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-800">
                  Chưa tách được: {result.failed.map((item) => item.name).join(', ')}. Lượt của các món này đã được hoàn lại. Thử chụp riêng món đó rồi dùng nút “Thêm” theo loại.
                </p>
              )}
              <p className="text-xs text-ink/50">Muốn sửa tên hoặc loại, bấm biểu tượng bút trên món đồ trong tủ.</p>
            </div>
          )}

          {error && <p className="rounded-2xl border border-red-200 bg-red-50 px-3 py-2 text-xs leading-5 text-red-700" role="alert">{error}</p>}
          {!result && <p className="flex items-center gap-1.5 text-xs text-ink/50"><Shirt size={13} /> Mỗi món dùng một lượt tạo ảnh. Món không tạo được sẽ được hoàn lượt.</p>}
        </div>

        <footer className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-black/[0.06] px-5 py-4 sm:px-7">
          {result ? (
            <>
              <button type="button" onClick={startOver} className="min-h-[44px] rounded-full border border-black/15 px-5 text-sm font-semibold text-ink transition hover:bg-black/[0.03]">
                Tách ảnh khác
              </button>
              <button type="button" onClick={onClose} className="min-h-[44px] rounded-full bg-[#111114] px-6 text-sm font-bold text-white transition hover:bg-black">
                Xong
              </button>
            </>
          ) : (
            <>
              {file && (
                <button type="button" onClick={() => inputRef.current?.click()} disabled={isExtracting} className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-black/15 px-5 text-sm font-semibold text-ink transition hover:bg-black/[0.03] disabled:opacity-40">
                  <Upload size={15} /> Đổi ảnh
                </button>
              )}
              <button
                type="button"
                onClick={() => void extract()}
                disabled={!file || isExtracting || maxItems === 0}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[#111114] px-6 text-sm font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isExtracting ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                {isExtracting ? 'Đang tách…' : 'Tách đồ bằng AI'}
              </button>
            </>
          )}
        </footer>
      </section>
    </div>,
    document.body,
  )
}
