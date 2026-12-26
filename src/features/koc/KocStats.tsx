import { BarChart3, Eye, Heart, Loader2, MousePointerClick, Shuffle, Table2, UserPlus, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { featureEnabled } from '../../lib/features'
import type { KocPostStats, KocStats, KocStatsDay, KocStatsRange, KocStatsTotals } from '../../../server/koc/types'
import { kocApi } from '../../services/koc-api'
import { appLocale, t } from '../../i18n'

type Metric = keyof KocStatsTotals

const metrics: Array<{ id: Metric; label: string; icon: typeof Eye }> = [
  { id: 'views', label: t('Lượt xem'), icon: Eye },
  { id: 'itemSaves', label: t('Lưu món'), icon: Heart },
  { id: 'remixes', label: t('Phối lại'), icon: Shuffle },
  { id: 'clicks', label: t('Bấm Mua'), icon: MousePointerClick },
]

const number = (value: number) => value.toLocaleString(appLocale())
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`
const segment = 'rounded-full px-3 py-1.5 text-xs font-bold transition'
const segmentClass = (active: boolean) => `${segment} ${active ? 'bg-ink text-white' : 'text-ink/70 hover:bg-black/5'}`

/** Nút chọn khoảng thời gian (7 ngày, 30 ngày, có thể thêm "Từ đầu"). */
function RangeToggle<T extends string | number>({ value, options, onChange, label }: {
  value: T
  options: Array<{ id: T; label: string }>
  onChange: (value: T) => void
  label: string
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-full border border-black/10 bg-white p-0.5">
      {options.map((option) => (
        <button key={String(option.id)} type="button" aria-pressed={value === option.id} onClick={() => onChange(option.id)} className={segmentClass(value === option.id)}>
          {option.label}
        </button>
      ))}
    </div>
  )
}

/**
 * Biểu đồ cột theo ngày cho một chỉ số (một chuỗi nên không cần chú thích; tiêu đề nêu tên chỉ số).
 * Rê chuột hoặc chạm vào cột để xem số; có nút xem dạng bảng cho trình đọc màn hình.
 */
export function DailyBars({ days, metric, label }: { days: KocStatsDay[]; metric: Metric | 'newFollowers'; label: string }) {
  const [active, setActive] = useState<number | null>(null)
  const [showTable, setShowTable] = useState(false)
  const tableId = useId()
  const values = days.map((day) => day[metric] ?? 0)
  const max = Math.max(1, ...values)
  const width = 640
  const height = 160
  const top = 12
  const bottom = 22
  const plot = height - top - bottom
  const slot = width / Math.max(days.length, 1)
  const gap = Math.min(6, slot * 0.25)
  const barWidth = Math.max(2, slot - gap)
  const radius = Math.min(4, barWidth / 2)
  const labelEvery = days.length > 14 ? 5 : 1
  const hovered = active === null ? null : days[active]

  return (
    <div>
      <div className="relative">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full overflow-visible text-sage-700" role="img" aria-label={t('{0} theo ngày, cao nhất {1}', label, number(Math.max(...values, 0)))}>
          <line x1={0} x2={width} y1={top + plot} y2={top + plot} className="stroke-ink/15" strokeWidth={1} />
          <text x={0} y={top - 2} className="fill-ink/65 text-[11px]">{number(max)}</text>
          {days.map((day, index) => {
            const value = values[index]!
            const barHeight = value ? Math.max(2, (value / max) * plot) : 0
            const x = index * slot + gap / 2
            const y = top + plot - barHeight
            const r = Math.min(radius, barHeight)
            return (
              <g key={day.day}>
                {barHeight > 0 && (
                  <path
                    d={`M${x},${top + plot} V${y + r} Q${x},${y} ${x + r},${y} H${x + barWidth - r} Q${x + barWidth},${y} ${x + barWidth},${y + r} V${top + plot} Z`}
                    fill="currentColor"
                    opacity={active === null || active === index ? 1 : 0.45}
                  />
                )}
                {index % labelEvery === 0 && (
                  <text x={x + barWidth / 2} y={height - 6} textAnchor="middle" className="fill-ink/65 text-[11px]">{shortDay(day.day)}</text>
                )}
                {/* Vùng bắt chuột rộng hơn cột để dễ trỏ. */}
                <rect
                  x={index * slot}
                  y={0}
                  width={slot}
                  height={top + plot}
                  fill="transparent"
                  onMouseEnter={() => setActive(index)}
                  onMouseLeave={() => setActive(null)}
                  onClick={() => setActive(active === index ? null : index)}
                />
              </g>
            )
          })}
        </svg>
        {hovered && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-xl border border-black/10 bg-white px-2.5 py-1.5 text-xs shadow-md"
            style={{ left: `${((active + 0.5) / days.length) * 100}%` }}
          >
            <span className="text-ink/70">{shortDay(hovered.day)}</span> · <b>{number(values[active]!)}</b> {label.toLowerCase()}
          </div>
        )}
      </div>
      <button type="button" aria-expanded={showTable} aria-controls={tableId} onClick={() => setShowTable(!showTable)} className="mt-1 flex items-center gap-1.5 text-xs font-bold text-ink/70 hover:text-ink">
        <Table2 size={13} aria-hidden="true" />{showTable ? t('Ẩn bảng số liệu') : t('Xem dạng bảng')}
      </button>
      {showTable && (
        <div id={tableId} className="mt-2 max-h-56 overflow-auto rounded-2xl border border-black/[0.07]">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-white text-ink/70"><tr><th className="px-3 py-2 font-semibold">{t('Ngày')}</th><th className="px-3 py-2 text-right font-semibold">{label}</th></tr></thead>
            <tbody>
              {days.map((day, index) => (
                <tr key={day.day} className="border-t border-black/[0.05]"><td className="px-3 py-1.5">{shortDay(day.day)}</td><td className="px-3 py-1.5 text-right tabular-nums">{number(values[index]!)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function Tile({ icon: Icon, label, value }: { icon: typeof Eye; label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-black/[0.07] bg-white p-3.5">
      <Icon size={16} className="text-sage-700" aria-hidden="true" />
      <b className="mt-2 block text-2xl tabular-nums">{value}</b>
      <p className="text-xs text-ink/70">{label}</p>
    </div>
  )
}

/** Mục "Số liệu" trong KOC Studio (KA7): tổng 7/30 ngày, biểu đồ theo ngày, 5 bài nổi bật. Ẩn danh. */
export function KocStatsPanel({ onOpenPost }: { onOpenPost: (postId: string, title: string) => void }) {
  const [days, setDays] = useState<KocStatsRange>(7)
  const [metric, setMetric] = useState<Metric | 'newFollowers'>('views')
  const [stats, setStats] = useState<KocStats | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    kocApi.stats(days)
      .then((value) => { if (active) setStats(value) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : t('Chưa tải được số liệu.')) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [days, reload])

  const metricOptions = [...metrics, ...(featureEnabled('follow') && stats?.newFollowers !== null && stats ? [{ id: 'newFollowers' as const, label: t('Người theo dõi mới'), icon: UserPlus }] : [])]
  const metricLabel = metricOptions.find((option) => option.id === metric)?.label ?? t('Lượt xem')
  const empty = stats && Object.values(stats.totals).every((value) => value === 0) && !(featureEnabled('follow') && stats.newFollowers)

  return (
    <section aria-labelledby="koc-stats-title" className="mb-6 rounded-[24px] border border-black/[0.07] bg-white/70 p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="koc-stats-title" className="flex items-center gap-2 font-display text-lg font-bold"><BarChart3 size={18} className="text-sage-700" aria-hidden="true" />{t('Số liệu')}</h2>
          <p className="text-xs text-ink/70">{t('Số liệu ẩn danh: bạn chỉ thấy tổng số, không thấy ai đã xem hay bấm.')}</p>
        </div>
        <RangeToggle label={t('Khoảng thời gian')} value={days} onChange={setDays} options={[{ id: 7, label: t('7 ngày') }, { id: 30, label: t('30 ngày') }]} />
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error} <button type="button" onClick={() => setReload((value) => value + 1)} className="ml-1 font-bold underline">{t('Thử lại')}</button>
        </div>
      ) : !stats ? (
        <div className="grid min-h-40 place-items-center text-ink/50"><Loader2 className="animate-spin" aria-label={t('Đang tải số liệu')} /></div>
      ) : (
        <div aria-busy={loading} className={loading ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {metrics.map((item) => <Tile key={item.id} icon={item.icon} label={item.label} value={number(stats.totals[item.id])} />)}
            {featureEnabled('follow') && stats.newFollowers !== null && <Tile icon={UserPlus} label={t('Người theo dõi mới')} value={number(stats.newFollowers)} />}
          </div>

          {empty ? (
            <p className="mt-4 rounded-2xl border border-dashed border-black/10 px-4 py-6 text-center text-sm text-ink/70">{t('Chưa có lượt tương tác nào trong')}{' '}{days}{' '}{t('ngày qua. Khi người xem mở bài, lưu món, phối lại hay bấm Mua, số liệu sẽ hiện ở đây.')}</p>
          ) : (
            <>
              <div className="mt-5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold">{metricLabel}{' '}{t('theo ngày')}</h3>
                  <div role="group" aria-label={t('Chỉ số trên biểu đồ')} className="flex flex-wrap gap-1">
                    {metricOptions.map((option) => (
                      <button key={option.id} type="button" aria-pressed={metric === option.id} onClick={() => setMetric(option.id)} className={segmentClass(metric === option.id)}>{option.label}</button>
                    ))}
                  </div>
                </div>
                <DailyBars days={stats.daily} metric={metric} label={metricLabel} />
              </div>

              <div className="mt-5">
                <h3 className="mb-2 text-sm font-bold">{t('Bài nổi bật')}</h3>
                {stats.topPosts.length ? (
                  <ol className="space-y-2">
                    {stats.topPosts.map((post, index) => (
                      <li key={post.postId} className="flex items-center gap-3 rounded-2xl border border-black/[0.06] bg-white p-2">
                        <span className="w-4 text-center text-xs font-bold text-ink/65">{index + 1}</span>
                        <div className="size-12 shrink-0 overflow-hidden rounded-xl bg-sage-50">
                          {post.coverUrl && <img src={post.coverUrl} alt="" loading="lazy" className="size-full object-cover" />}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-bold">{post.title || t('Chưa có tiêu đề')}</p>
                          <p className="text-xs text-ink/70 tabular-nums">
                            {number(post.views)} xem · {number(post.itemSaves)}{' '}{t('lưu ·')}{' '}{number(post.remixes)}{' '}{t('phối lại ·')}{' '}{number(post.clicks)}{' '}{t('bấm Mua')}</p>
                        </div>
                        <button type="button" onClick={() => onOpenPost(post.postId, post.title)} className="shrink-0 rounded-full border border-black/10 px-3 py-1.5 text-xs font-bold hover:bg-black/5" aria-label={t('Chi tiết số liệu bài {0}', post.title || t('chưa có tiêu đề'))}>{t('Chi tiết')}</button>
                      </li>
                    ))}
                  </ol>
                ) : <p className="text-xs text-ink/70">{t('Chưa có bài nào có lượt tương tác.')}</p>}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}

/** Số liệu một bài (KA6): tổng theo khoảng thời gian, biểu đồ lượt xem và bảng theo từng món. */
export function KocPostStatsDialog({ postId, title, onClose }: { postId: string; title: string; onClose: () => void }) {
  const [days, setDays] = useState<KocStatsRange | 'all'>(7)
  const [stats, setStats] = useState<KocPostStats | null>(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const closeRef = useRef<HTMLButtonElement | null>(null)
  const titleId = useId()

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('keydown', onKey); previous?.focus?.() }
  }, [onClose])

  useEffect(() => {
    let active = true
    setError('')
    kocApi.postStats(postId, days)
      .then((value) => { if (active) setStats(value) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : t('Chưa tải được số liệu bài.')) })
    return () => { active = false }
  }, [postId, days, reload])

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-[28px] bg-white p-5 shadow-2xl sm:rounded-[28px]"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-[.18em] text-sage-700">{t('Số liệu bài')}</p>
            <h2 id={titleId} className="truncate font-display text-lg font-bold">{title || t('Chưa có tiêu đề')}</h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label={t('Đóng')} className="grid size-9 shrink-0 place-items-center rounded-full border border-black/10 hover:bg-black/5"><X size={16} /></button>
        </div>
        <RangeToggle label={t('Khoảng thời gian')} value={days} onChange={setDays} options={[{ id: 7, label: t('7 ngày') }, { id: 30, label: t('30 ngày') }, { id: 'all', label: t('Từ đầu') }]} />

        {error ? (
          <div role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {error} <button type="button" onClick={() => setReload((value) => value + 1)} className="ml-1 font-bold underline">{t('Thử lại')}</button>
          </div>
        ) : !stats ? (
          <div className="grid min-h-40 place-items-center text-ink/50"><Loader2 className="animate-spin" aria-label={t('Đang tải số liệu')} /></div>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {metrics.map((item) => <Tile key={item.id} icon={item.icon} label={item.label} value={number(stats.totals[item.id])} />)}
            </div>
            <div className="mt-5">
              <h3 className="mb-2 text-sm font-bold">{t('Lượt xem theo ngày')}</h3>
              <DailyBars days={stats.daily} metric="views" label={t('Lượt xem')} />
            </div>
            <div className="mt-5">
              <h3 className="mb-2 text-sm font-bold">{t('Theo từng món')}</h3>
              {stats.items.length ? (
                <div className="overflow-x-auto rounded-2xl border border-black/[0.07]">
                  <table className="w-full min-w-[420px] text-left text-xs">
                    <thead className="bg-sage-50 text-ink/70">
                      <tr>
                        <th className="px-3 py-2 font-semibold">{t('Món')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t('Lưu món')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t('Phối lại')}</th>
                        <th className="px-3 py-2 text-right font-semibold">{t('Bấm Mua')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.items.map((item) => (
                        <tr key={item.position} className="border-t border-black/[0.05]">
                          <td className="px-3 py-2">
                            <b>{item.label}</b>
                            {item.productTitle && <span className="block max-w-[220px] truncate text-xs text-ink/70">{item.productTitle}</span>}
                          </td>
                          <td className="px-3 py-2 text-right tabular-nums">{number(item.itemSaves)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{number(item.remixes)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{number(item.clicks)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <p className="text-xs text-ink/70">{t('Bài chưa có món nào.')}</p>}
              <p className="mt-2 text-xs text-ink/65">{t('Lượt xem tính khi người dùng mở chi tiết bài, mỗi người tối đa một lượt mỗi ngày.')}</p>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
