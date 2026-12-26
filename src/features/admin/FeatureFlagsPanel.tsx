import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FeatureFlagView, FeatureKey } from '../../../server/features/types'
import { setFeatureFlags } from '../../lib/features'
import { adminApi } from '../../services/admin-api'
import { appLocale, t } from '../../i18n'

/** Bật/tắt tính năng cho mọi người dùng (chỉ quản trị viên). Máy chủ áp dụng ngay, mỗi lần đổi có trong Audit log. */
export function FeatureFlagsPanel() {
  const [items, setItems] = useState<FeatureFlagView[] | null>(null)
  const [busyKey, setBusyKey] = useState<FeatureKey | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    adminApi.featureFlags()
      .then(next => { if (active) setItems(next) })
      .catch((cause: unknown) => { if (active) setError(cause instanceof Error ? cause.message : t('Không tải được cờ tính năng.')) })
    return () => { active = false }
  }, [])

  const toggle = async (item: FeatureFlagView) => {
    setBusyKey(item.key)
    setError('')
    try {
      const next = await adminApi.setFeatureFlag(item.key, !item.enabled)
      setItems(next)
      // Trang của chính admin đổi theo ngay; người dùng khác thấy khi tải lại.
      setFeatureFlags(Object.fromEntries(next.map(flag => [flag.key, flag.enabled])))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không đổi được cờ tính năng.'))
    } finally {
      setBusyKey(null)
    }
  }

  if (!items) {
    return error
      ? <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>
      : <div className="grid min-h-40 place-items-center text-ink/50"><Loader2 className="animate-spin" /></div>
  }

  return (
    <section className="rounded-[28px] border border-black/[0.06] bg-panel p-6 shadow-sm">
      <h2 className="font-display text-xl font-bold text-ink">{t('Tính năng')}</h2>
      {error && <p role="alert" className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <ul className="mt-5 space-y-3">
        {items.map(item => (
          <li key={item.key} className="flex items-center gap-4 rounded-2xl border border-black/[0.06] bg-white/70 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-ink">
                {t(item.label)}
                {item.enabled !== item.defaultEnabled && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-bold text-amber-800">{t('Đã đổi')}</span>}
              </p>
              <p className="mt-0.5 text-xs text-ink/65">{t(item.description)}</p>
              {item.updatedAt && <p className="mt-1 text-xs text-ink/65">{t('Đổi lúc')}{' '}{new Date(item.updatedAt).toLocaleString(appLocale())}</p>}
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={item.enabled}
              aria-label={`${t(item.label)}: ${item.enabled ? t('đang bật') : t('đang tắt')}`}
              disabled={busyKey !== null}
              onClick={() => void toggle(item)}
              className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition disabled:opacity-50 ${item.enabled ? 'bg-sage-600' : 'bg-black/15'}`}
            >
              {busyKey === item.key
                ? <Loader2 size={14} className="mx-auto animate-spin text-white" />
                : <span className={`inline-block size-5 rounded-full bg-white shadow transition ${item.enabled ? 'translate-x-6' : 'translate-x-1'}`} />}
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
