import { BarChart3, Lightbulb, X } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { tryOnApi } from '../../services/try-on-api'
import { thumbnailProps } from '../../services/image-url'
import { facetLabel, facetSwatch, wardrobeFacets } from '../../shared/wardrobe/attribute-facets'
import { garmentCategoryLabels, type Garment, type GarmentCategory, type SavedOutfit } from '../../types/fitting-room'
import { analyzeClosetGaps } from '../outfits/recommendation/closet-gap-analyzer'
import { appLanguage, t } from '../../i18n'

const DAY = 86_400_000
const categories = Object.keys(garmentCategoryLabels) as GarmentCategory[]

/**
 * Thống kê tủ đồ trên web, cùng nội dung với màn "Thống kê tủ đồ" của mobile: màu, loại, món hay phối,
 * món lâu chưa dùng, cộng thêm gợi ý món nên bổ sung. Màu và phong cách lấy từ thuộc tính AI của món.
 */
export function WardrobeInsightsModal({ garments, onClose }: { garments: Garment[]; onClose: () => void }) {
  const [outfits, setOutfits] = useState<SavedOutfit[] | null>(null)
  const [outfitError, setOutfitError] = useState(false)

  useEffect(() => {
    let active = true
    tryOnApi.listOutfits().then((items) => { if (active) setOutfits(items) }).catch(() => { if (active) setOutfitError(true) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const stats = useMemo(() => {
    const now = Date.now()
    const uses = new Map<string, number>()
    const recentlyUsed = new Set<string>()
    for (const outfit of outfits ?? []) {
      const recent = Date.parse(outfit.createdAt) >= now - 30 * DAY
      for (const id of outfit.garmentIds) {
        uses.set(id, (uses.get(id) ?? 0) + 1)
        if (recent) recentlyUsed.add(id)
      }
    }
    const facets = wardrobeFacets(garments)
    return {
      byCategory: categories.map((category) => ({ category, count: garments.filter((item) => item.category === category).length })),
      colors: facets.filter((facet) => facet.kind === 'color'),
      styles: facets.filter((facet) => facet.kind === 'style'),
      favorites: garments.map((item) => ({ item, count: uses.get(item.id) ?? 0 }))
        .filter((entry) => entry.count > 0).sort((a, b) => b.count - a.count).slice(0, 4),
      dormant: outfits ? garments.filter((item) => !recentlyUsed.has(item.id) && now - Date.parse(item.createdAt) > 7 * DAY).slice(0, 10) : [],
      gaps: analyzeClosetGaps(garments),
    }
  }, [garments, outfits])

  const language = appLanguage()
  const coloredTotal = stats.colors.reduce((sum, facet) => sum + facet.count, 0)
  const maxCategory = Math.max(1, ...stats.byCategory.map((entry) => entry.count))
  const topColor = stats.colors[0]

  // Portal ra body: khung Tủ đồ có lớp xếp chồng riêng, render tại chỗ thì thanh trên cùng đè lên hộp thoại.
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/60 p-0 backdrop-blur-md sm:items-center sm:p-4"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="wardrobe-insights-title"
        className="flex max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-[28px] border border-white/60 bg-white/95 shadow-[0_24px_70px_rgba(23,33,29,0.22)] backdrop-blur-xl sm:max-h-[92dvh] sm:rounded-[28px] dark:border-white/10 dark:bg-panel/95"
      >
        <header className="flex items-center justify-between border-b border-black/[0.06] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <span className="grid size-9 place-items-center rounded-xl bg-ink text-canvas shadow-xs"><BarChart3 size={15} aria-hidden="true" /></span>
            <div>
              <h3 id="wardrobe-insights-title" className="text-sm font-bold text-ink">{t('Thống kê tủ đồ')}</h3>
              <p className="text-xs text-ink/65">
                {topColor && coloredTotal ? t('Tủ đồ nghiêng về màu {0}.', facetLabel(topColor, language).toLowerCase()) : t('{0} món đồ, {1} outfit đã tạo.', garments.length, outfits?.length ?? 0)}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} autoFocus className="grid size-8 place-items-center rounded-full text-ink/60 transition hover:bg-black/5 hover:text-ink" aria-label={t('Đóng')}>
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-6">
          {stats.gaps.length > 0 && (
            <Section title={t('Gợi ý bổ sung')}>
              <ul className="space-y-2.5">
                {stats.gaps.map((gap) => (
                  <li key={gap.title} className="flex gap-3 rounded-2xl border border-amber-200/70 bg-amber-50/70 p-3.5 dark:border-amber-300/20 dark:bg-amber-300/10">
                    <Lightbulb size={16} className="mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
                    <div className="text-xs leading-5">
                      <p className="font-bold text-ink">{gap.title}</p>
                      <p className="text-ink/65">{gap.description}</p>
                      <p className="mt-1 text-ink/80"><span className="font-semibold">{t('Gợi ý:')}</span>{' '}{gap.suggestedItem}. {gap.benefitText}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title={t('Bảng màu')}>
            {stats.colors.length === 0 ? (
              <p className="text-xs text-ink/70">{t('Chưa đọc được màu của món nào. Màu có sau khi AI phân tích ảnh món đồ.')}</p>
            ) : (
              <>
                <div className="flex h-7 overflow-hidden rounded-full border border-black/[0.06]">
                  {stats.colors.map((facet) => <div key={facet.key} style={{ flex: facet.count, background: facetSwatch(facet) ?? '#ccc' }} title={facetLabel(facet, language)} />)}
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  {stats.colors.map((facet) => (
                    <span key={facet.key} className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] px-2.5 py-1 text-xs text-ink/80 dark:bg-white/[0.06]">
                      <span className="size-3 rounded-full border border-black/15" style={{ background: facetSwatch(facet) ?? '#ccc' }} aria-hidden="true" />
                      {facetLabel(facet, language)} · {facet.count}
                    </span>
                  ))}
                </div>
              </>
            )}
          </Section>

          <Section title={t('Theo loại')}>
            <div className="space-y-2">
              {stats.byCategory.map((entry) => (
                <div key={entry.category} className="flex items-center gap-3 text-xs">
                  <span className="w-24 shrink-0 text-ink/75">{garmentCategoryLabels[entry.category]}</span>
                  <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/10">
                    <div className="h-full rounded-full bg-ink transition-[width] duration-700" style={{ width: `${Math.max(2, (entry.count / maxCategory) * 100)}%` }} />
                  </div>
                  <span className="w-7 text-right tabular-nums text-ink/70">{entry.count}</span>
                </div>
              ))}
            </div>
          </Section>

          {stats.styles.length > 0 && (
            <Section title={t('Phong cách')}>
              <div className="flex flex-wrap gap-2">
                {stats.styles.map((facet) => (
                  <span key={facet.key} className="rounded-full bg-black/[0.04] px-2.5 py-1 text-xs text-ink/80 dark:bg-white/[0.06]">{facetLabel(facet, language)} · {facet.count}</span>
                ))}
              </div>
            </Section>
          )}

          <Section title={t('Được phối nhiều nhất')}>
            {outfitError ? <p className="text-xs text-red-700">{t('Chưa tải được các bộ đồ đã lưu.')}</p>
              : !outfits ? <p className="text-xs text-ink/65">{t('Đang tải các bộ đồ đã lưu...')}</p>
                : stats.favorites.length === 0 ? <p className="text-xs text-ink/70">{t('Tạo outfit để xem bảng xếp hạng.')}</p>
                  : <GarmentStrip items={stats.favorites.map(({ item, count }) => ({ item, note: t('{0} outfit', count) }))} />}
          </Section>

          {outfits && (
            <Section title={t('Đang ngủ quên')}>
              {stats.dormant.length === 0 ? <p className="text-xs text-ink/70">{t('Mọi món đồ đều được dùng gần đây.')}</p> : (
                <>
                  <p className="mb-2 text-xs text-ink/70">{t('Chưa dùng trong 30 ngày qua.')}</p>
                  <GarmentStrip items={stats.dormant.map((item) => ({ item }))} />
                </>
              )}
            </Section>
          )}
        </div>
      </section>
    </div>,
    document.body,
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h4 className="mb-2.5 text-xs font-bold uppercase tracking-wide text-ink/70">{title}</h4>
      {children}
    </section>
  )
}

function GarmentStrip({ items }: { items: { item: Garment; note?: string }[] }) {
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(92px,1fr))] gap-3">
      {items.map(({ item, note }) => (
        <div key={item.id} className="min-w-0">
          <div className="garment-well aspect-square overflow-hidden rounded-2xl">
            <img {...thumbnailProps(item.frontProcessedUrl || item.frontOriginalUrl)} alt={item.name} loading="lazy" className="h-full w-full object-contain p-2" />
          </div>
          <p className="mt-1.5 truncate text-xs font-semibold text-ink" title={item.name}>{item.name}</p>
          {note && <p className="text-xs text-ink/65">{note}</p>}
        </div>
      ))}
    </div>
  )
}
