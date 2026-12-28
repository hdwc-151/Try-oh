import { Loader2, Palette } from 'lucide-react'
import { useEffect, useState } from 'react'
import { COLOR_OPTIONS, STYLE_OPTIONS, toggleProfileValue, type StyleProfileField } from '../../shared/recommendation/style-options'
import { DEFAULT_STYLE_PROFILE, fetchStyleProfile, saveStyleProfile } from '../../services/style-profile-api'
import { fetchWardrobeAnalysisConsent, saveWardrobeAnalysisConsent } from '../../services/wardrobe-analysis-consent-api'
import type { StyleProfile } from '../../types/recommendation-api'
import { t } from '../../i18n'

const GROUPS: { field: StyleProfileField; title: string; options: { id: string; label: string; hex?: string }[] }[] = [
  { field: 'favoriteStyles', title: t('Phong cách yêu thích'), options: STYLE_OPTIONS },
  { field: 'bannedStyles', title: t('Phong cách không bao giờ mặc'), options: STYLE_OPTIONS },
  { field: 'favoriteColors', title: t('Màu yêu thích'), options: COLOR_OPTIONS },
  { field: 'bannedColors', title: t('Màu không bao giờ mặc'), options: COLOR_OPTIONS },
]

/** Công tắc cho phép phân tích tủ đồ bằng AI; độc lập với việc tải hồ sơ gu. */
function WardrobeConsentRow() {
  const [consent, setConsent] = useState(false)
  const [loaded, setLoaded] = useState(false)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchWardrobeAnalysisConsent()
      .then((value) => { if (!cancelled) setConsent(value === true) })
      .catch(() => { if (!cancelled) setLoadFailed(true) })
      .finally(() => { if (!cancelled) setLoaded(true) })
    return () => { cancelled = true }
  }, [])

  const toggle = async () => {
    if (saving) return
    const previous = consent
    setConsent(!previous)
    setError(null)
    setSaving(true)
    try {
      setConsent(await saveWardrobeAnalysisConsent(!previous))
    } catch (err) {
      setConsent(previous)
      setError(err instanceof Error ? err.message : t('Không lưu được lựa chọn phân tích tủ đồ.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-4 flex items-start justify-between gap-3 border-t border-black/[0.06] pt-4 dark:border-white/10">
      <div>
        <p id="wardrobe-analysis-label" className="text-xs font-bold text-ink dark:text-stone-100">{t('Phân tích tủ đồ bằng AI')}</p>
        <p className="mt-0.5 text-xs text-ink/70 dark:text-stone-400">{t('Gửi ảnh món đồ cho AI nhận diện và học gu từ các bộ bạn chọn.')}</p>
        {loadFailed && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">{t('Không tải được lựa chọn phân tích tủ đồ.')}</p>}
        {error && <p role="alert" className="mt-1 text-xs text-red-700 dark:text-red-300">{error}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={consent}
        aria-labelledby="wardrobe-analysis-label"
        disabled={!loaded || loadFailed || saving}
        onClick={() => void toggle()}
        className={`relative mt-0.5 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] disabled:opacity-50 ${consent ? 'bg-[#111114] dark:bg-white' : 'bg-black/20 dark:bg-white/20'}`}
      >
        <span aria-hidden="true" className={`inline-block size-5 rounded-full bg-white shadow transition-transform dark:bg-stone-900 ${consent ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
    </div>
  )
}

/** Hồ sơ gu phối đồ (lưu trên máy chủ): bộ máy gợi ý dùng để cộng điểm và loại món bị cấm. */
export function StylePreferencesSection() {
  const [profile, setProfile] = useState<StyleProfile>(DEFAULT_STYLE_PROFILE)
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchStyleProfile()
      .then((value) => { if (!cancelled) setProfile(value) })
      .catch(() => { if (!cancelled) setLoadFailed(true) })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const save = async () => {
    setSaving(true)
    setMessage(null)
    try {
      setProfile(await saveStyleProfile(profile))
      setMessage({ tone: 'success', text: t('Đã lưu gu phối đồ.') })
    } catch (error) {
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t('Không lưu được gu phối đồ.') })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="rounded-[26px] border border-black/[0.08] bg-white p-5 shadow-xs dark:border-white/10 dark:bg-stone-900">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink dark:text-stone-100"><Palette size={16} />{' '}{t('Gu phối đồ')}</h2>
      {loading ? <Loader2 size={18} className="mt-4 animate-spin text-ink/50" /> : loadFailed ? (
        <p role="alert" className="mt-4 text-xs text-red-700">{t('Không tải được gu phối đồ.')}</p>
      ) : (
        <div className="mt-4 space-y-4">
          {GROUPS.map((group) => (
            <div key={group.field} role="group" aria-label={group.title}>
              <p className="mb-2 text-xs font-bold text-ink/70 dark:text-stone-400">{group.title}</p>
              <div className="flex flex-wrap gap-1.5">
                {group.options.map((option) => {
                  const active = profile[group.field].includes(option.id)
                  return (
                    <button
                      key={option.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setProfile((current) => toggleProfileValue(current, group.field, option.id))}
                      className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111114] ${
                        active ? 'bg-[#111114] text-white dark:bg-white dark:text-black' : 'border border-black/10 bg-white text-ink/70 hover:border-black/25 dark:border-white/10 dark:bg-stone-800 dark:text-stone-300'
                      }`}
                    >
                      {option.hex && <span aria-hidden="true" className="size-3 rounded-full border border-black/15" style={{ backgroundColor: option.hex }} />}
                      {t(option.label)}
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
          <label className="block text-xs font-bold text-ink/70 dark:text-stone-400">
            <span className="flex justify-between"><span>{t('Ưu tiên chỉn chu')}</span><span>{t('Ưu tiên thoải mái')}</span></span>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={profile.comfortPriority}
              onChange={(event) => setProfile((current) => ({ ...current, comfortPriority: Number(event.target.value) as StyleProfile['comfortPriority'] }))}
              aria-label={t('Mức ưu tiên thoải mái')}
              className="mt-2 w-full accent-[#111114]"
            />
          </label>
          {message && <p role={message.tone === 'error' ? 'alert' : 'status'} className={`text-xs ${message.tone === 'error' ? 'text-red-700' : 'text-sage-800'}`}>{message.text}</p>}
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#111114] px-4 text-xs font-bold text-white transition hover:bg-black disabled:opacity-50 dark:bg-white dark:text-black"
          >
            {saving && <Loader2 size={13} className="animate-spin" />}{' '}{t('Lưu gu phối đồ')}</button>
        </div>
      )}
      <WardrobeConsentRow />
    </section>
  )
}
