import { Camera, Download, Eye, Maximize2, RefreshCw } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { type AngleGenerationState, type TryOnAngle } from '../../types/fitting-room'
import { ImageLightbox } from '../../shared/components/ImageLightbox'
import { DotMatrixRingLoader } from './DotMatrixRingLoader'
import { t } from '../../i18n'

const angles: Array<{ key: TryOnAngle; label: string }> = [
  { key: 'front', label: t('Góc trước') },
  { key: 'back', label: t('Góc sau') },
]

type ResultStageProps = {
  states: Record<TryOnAngle, AngleGenerationState>
  onRegenerate: (angle: TryOnAngle) => Promise<void>
  onSelectImage: () => void
  /** Lý do chưa tạo được ảnh (thiếu ảnh, chưa đồng ý, chưa chọn đồ, hết lượt); null là tạo được (T14). */
  blockedReason?: string | null
  /** Mở Bộ đồ của tôi (bộ vừa tạo đã được lưu ở đó, hoặc để xoá bớt khi đầy). */
  onOpenOutfits?: () => void
}

/**
 * Ảnh trên R2 được chuyển hướng sang tên miền khác, khi đó trình duyệt bỏ qua `download` và chỉ mở ảnh.
 * `proxy=1` bắt máy chủ trả ảnh cùng tên miền nên tải xuống được thật.
 */
function downloadUrl(url: string) {
  return url.startsWith('/uploads/') ? url + (url.includes('?') ? '&' : '?') + 'proxy=1' : url
}

export function ResultStage({ states, onRegenerate, onSelectImage, blockedReason = null, onOpenOutfits }: ResultStageProps) {
  const blocked = Boolean(blockedReason)
  // So sánh trước/sau: góc nào đang bật thì hiện ảnh gốc thay cho kết quả.
  const [showOriginal, setShowOriginal] = useState<TryOnAngle | null>(null)
  const personImage = useFittingRoomStore((state) => state.personImage)
  // Hai ô luôn cùng một tỉ lệ, lấy theo ảnh vừa tạo (AI trả 4:5 hoặc theo ảnh toàn thân); chưa có ảnh thì 4:5.
  const [ratio, setRatio] = useState(0.8)
  const [lightboxImage, setLightboxImage] = useState<{ src: string; alt: string } | null>(null)

  return (
    <section
      aria-label={t('Kết quả thử đồ')}
      style={{ '--stage-ratio': ratio } as CSSProperties}
      // Màn rộng: ô không cao quá khung trái (chiều cao này đi theo lưới Phòng thử trong App.tsx).
      className="grid grid-cols-1 content-start gap-4 sm:grid-cols-2 lg:grid-cols-[repeat(2,minmax(0,calc(max(100dvh-109px,520px)*var(--stage-ratio))))] lg:justify-center"
    >
      {angles.map((angle) => {
        // Góc sau chỉ hiện kết quả/lỗi của chính nó khi góc trước đã xong; trước đó chỉ "Chờ tạo góc trước".
        const waitingForFront = angle.key === 'back' && states.front.status !== 'success'
        const state: AngleGenerationState = waitingForFront && states.back.status !== 'success'
          ? { status: 'idle', result: null, error: null }
          : states[angle.key]
        return (
          <div
            key={angle.key}
            className="group relative grid aspect-[var(--stage-ratio)] place-items-center overflow-hidden rounded-[28px] border border-black/[0.07] bg-gradient-to-b from-white to-[#f3f0ea] dark:border-white/10 dark:from-[#1d2220] dark:to-[#161a18]"
          >
            <span className="absolute left-4 top-4 z-10 rounded-full border border-black/[0.07] bg-white/90 px-3.5 py-1.5 text-xs font-bold text-ink dark:border-white/10 dark:bg-[#232826]/90">{angle.label}</span>

            {state.status === 'success' && state.result ? (
              <>
                <div className="absolute inset-0">
                  <img
                    src={showOriginal === angle.key && personImage ? personImage.imageUrl : state.result.imageUrl}
                    alt={showOriginal === angle.key ? t('Ảnh gốc của bạn') : t('Kết quả {0}', angle.label.toLowerCase())}
                    onLoad={(event) => {
                      const { naturalWidth, naturalHeight } = event.currentTarget
                      if (showOriginal !== angle.key && angle.key === 'front' && naturalHeight > 0) setRatio(Math.min(1, Math.max(0.5, naturalWidth / naturalHeight)))
                    }}
                    onClick={() => setLightboxImage({ src: state.result!.imageUrl, alt: t('Kết quả {0}', angle.label) })}
                    className={'h-full w-full cursor-zoom-in transition-[transform,opacity] duration-500 group-hover:scale-[1.015] ' + (showOriginal === angle.key ? 'object-contain opacity-90' : 'object-cover')}
                  />
                </div>


                {/* Công cụ ảnh: cột nút tròn chỉ có biểu tượng, luôn hiện. */}
                <div className="absolute bottom-3.5 right-3.5 z-10 flex flex-col gap-2">
                  {personImage && (
                    <button
                      type="button"
                      aria-pressed={showOriginal === angle.key}
                      onClick={() => setShowOriginal((current) => (current === angle.key ? null : angle.key))}
                      className={'stage-tool ' + (showOriginal === angle.key ? 'is-on' : '')}
                      title={showOriginal === angle.key ? t('Xem kết quả') : t('So với ảnh gốc')}
                      aria-label={showOriginal === angle.key ? t('Xem kết quả') : t('So với ảnh gốc')}
                    >
                      <Eye size={15} aria-hidden="true" />
                    </button>
                  )}
                  <a href={downloadUrl(state.result.imageUrl)} download className="stage-tool" title={t('Tải về')} aria-label={t('Tải về')}>
                    <Download size={15} aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setLightboxImage({ src: state.result!.imageUrl, alt: t('Kết quả {0}', angle.label) })}
                    className="stage-tool"
                    title={t('Phóng to ảnh')}
                    aria-label={t('Phóng to ảnh')}
                  >
                    <Maximize2 size={15} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void onRegenerate(angle.key)}
                    disabled={blocked}
                    className="stage-tool disabled:cursor-not-allowed disabled:opacity-40"
                    title={blockedReason ?? t('Tạo lại góc này (trừ 1 lượt tạo ảnh)')}
                    aria-label={t('Tạo lại')}
                  >
                    <RefreshCw size={15} aria-hidden="true" />
                  </button>
                </div>
              </>
            ) : state.status === 'loading' ? (
              <DotMatrixRingLoader label={angle.label} startedAt={state.startedAt ?? Date.now()} />
            ) : state.status === 'error' ? (
              <div className="max-w-xs px-5 text-center">
                <div className="mx-auto mb-2.5 grid size-10 place-items-center rounded-2xl bg-red-100 text-red-600">
                  <RefreshCw size={16} />
                </div>
                <p role="alert" className="text-xs leading-5 text-red-700 font-medium">{state.error}</p>
                {state.limitReached ? (
                  onOpenOutfits && (
                    <button
                      type="button"
                      onClick={onOpenOutfits}
                      className="mt-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#16171b] px-4 py-1.5 text-xs font-bold text-white shadow-xs transition hover:bg-black"
                    >{t('Mở Bộ đồ của tôi')}</button>
                  )
                ) : (
                <button
                  type="button"
                  onClick={() => void onRegenerate(angle.key)}
                  disabled={blocked}
                  title={blockedReason ?? undefined}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-4 py-1.5 text-xs font-bold text-red-700 shadow-xs transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <RefreshCw size={12} />{' '}{t('Thử lại')}</button>
                )}
              </div>
            ) : (
              <div className="text-center px-6">
                <button
                  type="button"
                  onClick={onSelectImage}
                  className="mx-auto mb-3 grid size-14 place-items-center rounded-3xl border border-black/[0.07] bg-white/60 text-ink/60 shadow-xs backdrop-blur-xs transition hover:border-sage-300 hover:bg-white hover:text-sage-700 hover:shadow-sm dark:border-white/10 dark:bg-white/[0.06] dark:text-ink/45 dark:hover:border-white/20 dark:hover:bg-white/10 dark:hover:text-ink"
                  aria-label={t('Chọn ảnh toàn thân cho {0}', angle.label.toLowerCase())}
                  title={t('Chọn ảnh toàn thân')}
                >
                  <Camera size={24} strokeWidth={1.5} />
                </button>
                {angle.key === 'back' && states.front.status === 'success' ? (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-ink/70">{t('Ảnh góc sau chưa tạo')}</p>
                    <p className="text-xs leading-4 text-ink/65 max-w-[200px] mx-auto">{t('Tạo góc sau để xem bộ đồ từ cả hai phía')}</p>
                    <button
                      type="button"
                      onClick={() => void onRegenerate('back')}
                      disabled={blocked}
                      className="inline-flex items-center gap-2 rounded-full bg-[#16171b] px-4 py-2 text-xs font-bold text-white shadow-md transition hover:bg-black hover:scale-105 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:scale-100"
                    >{t('Tạo góc sau')}</button>
                    <p className="text-xs text-ink/65">{blockedReason ?? t('Trừ 1 lượt tạo ảnh')}</p>
                  </div>
                ) : (
                  <p className="text-sm font-bold text-ink/75">{angle.key === 'back' ? t('Tạo góc trước rồi tới góc sau') : t('Ảnh sẽ hiện ở đây')}</p>
                )}
              </div>
            )}
          </div>
        )
      })}

      {lightboxImage && (
        <ImageLightbox
          open={Boolean(lightboxImage)}
          src={lightboxImage.src}
          alt={lightboxImage.alt}
          onClose={() => setLightboxImage(null)}
        />
      )}
    </section>
  )
}
