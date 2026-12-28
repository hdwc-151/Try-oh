import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, X } from 'lucide-react'
import { garmentApi } from '../../services/garment-api'
import { appLanguage, t, tServer } from '../../i18n'
import type { Garment, GarmentCategory } from '../../types/fitting-room'
import { readPendingLookSavedAt } from './pending-look'
import { RUNWAY_LOOKS } from './runway-looks'

/** Món runway → loại đồ trong tủ. Tên món không có trong bảng thì vào "accessories". */
const SLUG_CATEGORY: Record<string, GarmentCategory> = {
  shirt: 'tops',
  polo: 'tops',
  henley: 'tops',
  turtleneck: 'tops',
  sweater: 'tops',
  jeogori: 'tops',
  kimono: 'tops',
  robe: 'tops',
  top: 'tops',
  jacket: 'outerwear',
  coat: 'outerwear',
  trousers: 'bottoms',
  joggers: 'bottoms',
  skirt: 'bottoms',
  pants: 'bottoms',
  cargo: 'bottoms',
  hakama: 'bottoms',
  jeans: 'bottoms',
  sneakers: 'shoes',
  boots: 'shoes',
  heels: 'shoes',
  pumps: 'shoes',
  shoes: 'shoes',
  sandals: 'shoes',
  overshirt: 'tops',
  sweatshirt: 'tops',
  tank: 'tops',
  knit: 'tops',
  blouse: 'tops',
  windbreaker: 'outerwear',
  blazer: 'outerwear',
  puffer: 'outerwear',
  trench: 'outerwear',
  chinos: 'bottoms',
  shorts: 'bottoms',
  dress: 'onepiece',
  espadrilles: 'shoes',
  slingbacks: 'shoes',
  tie: 'accessories',
  cap: 'accessories',
  scarf: 'accessories',
  bag: 'accessories',
  belt: 'accessories',
  sash: 'accessories',
  obi: 'accessories',
}

const categoryOf = (slug: string): GarmentCategory => SLUG_CATEGORY[slug] ?? 'accessories'

type PendingLookCardProps = {
  lookIndex: number
  userId: string
  onGarmentAdded: (garment: Garment) => void
  /** Thêm xong toàn bộ món: xoá bộ đang chờ và mở phòng thử. */
  onDone: () => void
  /** Bỏ qua (hoặc bộ không hợp lệ): xoá bộ đang chờ. */
  onDismiss: () => void
}

/** Thẻ không chặn màn hình: đề nghị thêm các món của bộ khách đã chọn ở landing vào tủ đồ. */
export function PendingLookCard({ lookIndex, userId, onGarmentAdded, onDone, onDismiss }: PendingLookCardProps) {
  const look = RUNWAY_LOOKS[lookIndex]
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [addedCount, setAddedCount] = useState(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  useEffect(() => {
    if (!look) onDismiss()
  }, [look, onDismiss])

  if (!look) return null

  const language = appLanguage()
  const title = look.title[language]
  const items = look.items.map(item => ({ ...item, name: item.name[language] }))
  const total = items.length

  const addAll = async () => {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      // Chống lưu trùng độc lập với trạng thái component (thẻ có thể bị gỡ rồi gắn lại, hoặc mất phản hồi do mạng):
      // mỗi lượt nhập (lần đầu lẫn thử lại) đọc lại tủ đồ một lần và bỏ qua món đã có món cùng tên + loại
      // tạo sau thời điểm khách chọn bộ (savedAt). Không đọc được tủ đồ thì cứ tải lên như bình thường.
      const existingKeys = new Set<string>()
      const savedAt = readPendingLookSavedAt()
      if (savedAt !== null) {
        try {
          const existing = await garmentApi.list({ force: true })
          for (const garment of existing) {
            if (Date.parse(garment.createdAt) >= savedAt) existingKeys.add(`${garment.category}\u0000${garment.name}`)
          }
        } catch {
          // Bỏ qua bước kiểm tra.
        }
      }
      let doneCount = 0
      for (let position = 0; position < total; position += 1) {
        if (!mountedRef.current) return
        const item = items[position]
        if (existingKeys.has(`${categoryOf(item.slug)}\u0000${item.name}`)) {
          doneCount += 1
          setAddedCount(doneCount)
          continue
        }
        setProgress(position + 1)
        const response = await fetch(item.src)
        if (!mountedRef.current) return
        if (!response.ok) throw new Error(t('Không tải được ảnh món đồ.'))
        const blob = await response.blob()
        if (!mountedRef.current) return
        // SPA có thể trả index.html (200) khi thiếu ảnh: không phải ảnh thì coi là lỗi món này.
        if (!blob.type.startsWith('image/')) throw new Error(t('Không tải được ảnh món đồ.'))
        const file = new File([blob], `${item.slug}.webp`, { type: blob.type })
        // Ảnh mẫu đã tách nền sẵn: dùng làm cả ảnh gốc lẫn ảnh đã xử lý.
        const garment = await garmentApi.create({
          name: item.name,
          category: categoryOf(item.slug),
          frontOriginal: file,
          frontProcessed: file,
          backOriginal: null,
          backProcessed: null,
          expectedUserId: userId,
        })
        if (!mountedRef.current) return
        doneCount += 1
        onGarmentAdded(garment)
        setAddedCount(doneCount)
      }
      if (!mountedRef.current) return
      onDone()
    } catch (caught) {
      if (!mountedRef.current) return
      // Giữ thẻ để thử lại các món còn lại. Chỉ lỗi API (garmentApi ném `new Error` thuần sau khi máy chủ phản hồi,
      // và lỗi tiếng Việt của chính thẻ này) mới giữ thông báo, được dịch theo ngôn ngữ; mọi lỗi khác
      // (TypeError "Failed to fetch", AbortError…) là lỗi kết nối nên báo tiếng Việt chung.
      if (caught instanceof Error && caught.constructor === Error) {
        setError(tServer(caught.message) ?? t('Không thể thêm món đồ vào tủ.'))
      } else {
        setError(t('Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.'))
      }
    } finally {
      if (mountedRef.current) setBusy(false)
    }
  }

  return (
    <section
      role="region"
      aria-label={t('Bộ đồ bạn đã chọn')}
      className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[65] rounded-2xl border border-black/10 bg-panel p-4 shadow-2xl lg:inset-x-auto lg:bottom-6 lg:right-6 lg:w-96"
    >
      <button
        type="button"
        onClick={onDismiss}
        disabled={busy}
        aria-label={t('Đóng')}
        className="absolute right-2 top-2 grid size-9 place-items-center rounded-full text-ink/60 hover:bg-black/5 disabled:opacity-40"
      >
        <X size={16} aria-hidden="true" />
      </button>
      <p className="pr-8 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink/65">{t('Bộ đồ bạn đã chọn')}</p>
      <p className="mt-1 pr-8 text-sm font-semibold text-ink">{title}</p>
      <div className="mt-3 flex items-end gap-2 overflow-x-auto pb-1">
        <img src={look.image} alt="" draggable={false} className="h-24 w-auto shrink-0 object-contain" />
        {items.map((item) => (
          <img key={item.src} src={item.src} alt={item.name} title={item.name} draggable={false} className="h-14 w-14 shrink-0 rounded-lg bg-black/[0.04] object-contain p-1" />
        ))}
      </div>
      {error && <p role="alert" className="mt-3 text-xs font-medium text-red-600">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void addAll()}
          disabled={busy}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-ink px-4 text-xs font-semibold text-white disabled:opacity-60"
        >
          {busy && <LoaderCircle size={14} className="animate-spin" aria-hidden="true" />}
          <span aria-live="polite">
            {busy
              ? t('Đang thêm {0}/{1}…', progress, total)
              : addedCount > 0
                ? t('Thử lại các món còn lại')
                : t('Thêm {0} món vào tủ đồ', total)}
          </span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          disabled={busy}
          className="min-h-11 rounded-xl px-3 text-xs font-semibold text-ink/70 hover:bg-black/5 disabled:opacity-40"
        >
          {t('Bỏ qua')}
        </button>
      </div>
    </section>
  )
}
