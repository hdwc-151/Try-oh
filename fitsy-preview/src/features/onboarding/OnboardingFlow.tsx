import { ArrowLeft, ArrowRight, Camera, Check, LockKeyhole, Shirt, Sparkles, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { SocialSnapshot } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import type { AuthUser } from '../../types/auth'
import { BrandMark } from '../../shared/components/BrandMark'
import { storageKeys, writeStoredValue } from '../../services/local-storage-keys'

type OnboardingFlowProps = {
  user: AuthUser
  hasGarments: boolean
  onComplete: (destination: 'upload' | 'fitting') => void
}

const TOTAL_STEPS = 6

const usernameFrom = (value: string, id: string) => {
  const normalized = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return (normalized.length >= 3 ? normalized : `user_${id.replace(/-/g, '').slice(0, 12)}`).slice(0, 40)
}

const STYLE_OPTIONS = [
  { id: 'minimal', label: 'Tối giản (Minimalism)', desc: 'Đơn giản, tinh tế, dễ kết hợp', icon: '☕' },
  { id: 'smart_casual', label: 'Công sở (Smart Casual)', desc: 'Lịch sự, chỉn chu, hiện đại', icon: '💼' },
  { id: 'streetwear', label: 'Năng động (Streetwear)', desc: 'Phóng khoáng, trẻ trung, cá tính', icon: '🛹' },
  { id: 'classic', label: 'Thanh lịch (Classic)', desc: 'Trang nhã, trường tồn theo năm tháng', icon: '✨' },
]

const PALETTE_OPTIONS = [
  { id: 'neutral', label: 'Trung tính', desc: 'Đen, Trắng, Xám, Be', colorDots: ['#171717', '#ffffff', '#9ca3af', '#d4c5b9'] },
  { id: 'warm', label: 'Tông ấm', desc: 'Nâu, Be, Cam đất, Nude', colorDots: ['#78350f', '#d97706', '#d4c5b9', '#fef3c7'] },
  { id: 'cool', label: 'Tông lạnh', desc: 'Xanh denim, Navy, Xanh rêu', colorDots: ['#1e3a8a', '#2563eb', '#15803d', '#64748b'] },
  { id: 'bright', label: 'Tươi sáng', desc: 'Pastel, Màu nổi bật', colorDots: ['#f43f5e', '#eab308', '#ec4899', '#38bdf8'] },
]

const PRIORITY_OPTIONS = [
  { id: 'comfort', label: 'Thoải mái', desc: 'Dễ chịu cả ngày', icon: '☁️' },
  { id: 'neat', label: 'Chỉn chu', desc: 'Gọn gàng, lịch thiệp', icon: '👔' },
  { id: 'quick', label: 'Nhanh gọn', desc: 'Tiết kiệm thời gian', icon: '⚡' },
  { id: 'trendy', label: 'Nổi bật', desc: 'Có điểm nhấn', icon: '🌟' },
]

export function OnboardingFlow({ user, hasGarments, onComplete }: OnboardingFlowProps) {
  const [step, setStep] = useState(0)
  const [snapshot, setSnapshot] = useState<SocialSnapshot | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [username, setUsername] = useState(() => usernameFrom(user.displayName, user.id))
  const [birthDate, setBirthDate] = useState('')
  const [defaultVisibility, setDefaultVisibility] = useState<'private' | 'friends'>('private')
  const [invitePolicy, setInvitePolicy] = useState<'known' | 'code'>('known')

  // Khảo sát sở thích thời trang
  const [selectedStyles, setSelectedStyles] = useState<string[]>(['minimal', 'smart_casual'])
  const [selectedPalettes, setSelectedPalettes] = useState<string[]>(['neutral'])
  const [priority, setPriority] = useState<'comfort' | 'neat' | 'trendy' | 'quick' | null>('comfort')

  const load = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await socialApi.snapshot()
      setSnapshot(data)
      setUsername(data.me.username.startsWith('user_') ? usernameFrom(user.displayName, user.id) : data.me.username)
      setBirthDate(data.me.birthDate ?? '')
      setDefaultVisibility(data.me.defaultVisibility)
      setInvitePolicy(data.me.invitePolicy === 'code' ? 'code' : 'known')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không thể tải hồ sơ.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const progress = useMemo(() => Math.round(((step + 1) / TOTAL_STEPS) * 100), [step])

  const saveAndFinish = async (destination: 'upload' | 'fitting') => {
    if (!snapshot) return
    setSaving(true)
    setError('')
    try {
      await socialApi.act('settings', {
        username,
        birthDate: snapshot.me.birthDate ? undefined : birthDate,
        invitePolicy,
        defaultVisibility,
      })

      // Lưu sở thích thời trang vào bộ nhớ cục bộ
      const stylePrefs = {
        styles: selectedStyles,
        palette: selectedPalettes,
        priority: priority ?? undefined,
      }
      writeStoredValue(storageKeys.stylePreferences(user.id), JSON.stringify(stylePrefs))
      writeStoredValue(storageKeys.onboarding(user.id), 'complete')

      onComplete(destination)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Chưa thể lưu thiết lập.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="fixed inset-0 z-[100] grid place-items-center bg-canvas">
        <Sparkles className="animate-pulse text-sage-600" />
        <span className="sr-only">Đang chuẩn bị hồ sơ</span>
      </div>
    )
  }

  if (!snapshot) {
    return (
      <div className="fixed inset-0 z-[100] grid place-items-center bg-canvas p-5">
        <div className="max-w-sm rounded-[28px] bg-panel p-6 text-center shadow-soft">
          <p className="font-bold text-ink">Chưa thể chuẩn bị hồ sơ</p>
          <p className="mt-2 text-sm text-red-600">{error}</p>
          <button onClick={() => void load()} className="mt-5 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white">
            Thử lại
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-canvas/95 p-0 backdrop-blur-xl sm:p-6">
      <div className="mx-auto flex min-h-full max-w-3xl items-center">
        <section className="min-h-[100dvh] w-full overflow-hidden border border-black/[0.07] bg-panel shadow-[0_30px_90px_rgba(23,33,29,0.18)] sm:min-h-0 sm:rounded-[32px]">
          <div className="h-1.5 bg-black/[0.05]">
            <div className="h-full bg-sage-600 transition-[width] duration-500" style={{ width: `${progress}%` }} />
          </div>
          <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-10">
            <div className="mb-7 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-[0.2em] text-sage-700">
                Thiết lập {step + 1}/{TOTAL_STEPS}
              </span>
              <span className="text-xs font-semibold text-ink/35">Fitsy</span>
            </div>

            {step === 0 && (
              <div className="py-6 text-center">
                <BrandMark className="mx-auto size-16" label="Fitsy" />
                <h1 className="mt-6 font-display text-3xl font-bold text-ink sm:text-4xl">Tủ đồ của bạn</h1>
                <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-ink/55">
                  Số hoá tủ đồ, phối trang phục thông minh.
                </p>
              </div>
            )}

            {step === 1 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-ink">Hồ sơ cá nhân</h2>
                <p className="mt-1.5 text-xs text-ink/50">Thiết lập thông tin tài khoản.</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-[160px_1fr]">
                  <div>
                    <p className="mb-2 text-xs font-bold text-ink/55">Ảnh đại diện</p>
                    <div className="grid size-24 place-items-center rounded-2xl bg-gradient-to-br from-stone-100 to-stone-200 font-display text-2xl font-bold text-ink">
                      {user.displayName.trim().slice(0, 2).toUpperCase()}
                    </div>
                  </div>
                  <div className="space-y-4">
                    <label className="block text-xs font-bold text-ink/55">
                      Username
                      <input
                        value={username}
                        onChange={(event) =>
                          setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 40))
                        }
                        pattern="[a-z0-9_]{3,40}"
                        required
                        className="mt-1.5 w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-ink outline-none focus:ring-2 focus:ring-sage-400"
                      />
                    </label>
                    <label className="block text-xs font-bold text-ink/55">
                      Ngày sinh
                      <input
                        type="date"
                        value={birthDate}
                        disabled={Boolean(snapshot.me.birthDate)}
                        max={new Date().toISOString().slice(0, 10)}
                        onChange={(event) => setBirthDate(event.target.value)}
                        className="mt-1.5 w-full rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-ink outline-none focus:ring-2 focus:ring-sage-400 disabled:opacity-60"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {step === 2 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-ink">Gu thời trang</h2>
                <p className="mt-1.5 text-xs text-ink/50">
                  Chọn sở thích để nhận gợi ý phù hợp.
                </p>

                {/* 1. Phong cách yêu thích */}
                <div className="mt-6">
                  <label className="block text-xs font-bold uppercase tracking-wider text-ink/55 mb-2.5">
                    Phong cách
                  </label>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {STYLE_OPTIONS.map((opt) => {
                      const isSelected = selectedStyles.includes(opt.id)
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            setSelectedStyles((prev) =>
                              prev.includes(opt.id) ? prev.filter((s) => s !== opt.id) : [...prev, opt.id]
                            )
                          }}
                          className={`btn-mobile-invert flex min-h-[44px] items-start rounded-2xl border p-3.5 text-left transition-all ${
                            isSelected
                              ? 'border-[#111114] bg-white ring-1 ring-[#111114]'
                              : 'border-black/[0.08] bg-white hover:border-black/20'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-sm text-ink">{opt.label}</span>
                              {isSelected && <Check size={16} className="text-ink font-bold" />}
                            </div>
                            <span className="mt-0.5 block text-xs text-ink/45">{opt.desc}</span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 2. Bảng màu ưa chuộng */}
                <div className="mt-6 pt-5 border-t border-black/[0.06]">
                  <label className="block text-xs font-bold uppercase tracking-wider text-ink/55 mb-2.5">
                    Bảng màu
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {PALETTE_OPTIONS.map((pal) => {
                      const isSelected = selectedPalettes.includes(pal.id)
                      return (
                        <button
                          key={pal.id}
                          type="button"
                          onClick={() => {
                            setSelectedPalettes((prev) =>
                              prev.includes(pal.id) ? prev.filter((p) => p !== pal.id) : [...prev, pal.id]
                            )
                          }}
                          className={`btn-mobile-invert flex min-h-[44px] flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                            isSelected
                              ? 'border-[#111114] bg-white ring-1 ring-[#111114]'
                              : 'border-black/[0.08] bg-white hover:border-black/20'
                          }`}
                        >
                          <div className="flex items-center gap-1 mb-2">
                            {pal.colorDots.map((dot, i) => (
                              <span
                                key={i}
                                className="size-3.5 rounded-full border border-black/10"
                                style={{ backgroundColor: dot }}
                              />
                            ))}
                          </div>
                          <span className="font-bold text-xs text-ink">{pal.label}</span>
                          <span className="text-[10px] text-ink/45 mt-0.5">{pal.desc}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* 3. Tiêu chí ưu tiên */}
                <div className="mt-6 pt-5 border-t border-black/[0.06]">
                  <label className="block text-xs font-bold uppercase tracking-wider text-ink/55 mb-2.5">
                    Ưu tiên hàng đầu
                  </label>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {PRIORITY_OPTIONS.map((p) => {
                      const isSelected = priority === p.id
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setPriority((prev) => (prev === p.id ? null : (p.id as any)))}
                          className={`btn-mobile-invert flex min-h-[44px] flex-col items-start rounded-2xl border p-3 text-left transition-all ${
                            isSelected
                              ? 'border-[#111114] bg-white ring-1 ring-[#111114]'
                              : 'border-black/[0.08] bg-white hover:border-black/20'
                          }`}
                        >
                          <span className="font-bold text-xs text-ink block">{p.label}</span>
                          <span className="text-[10px] text-ink/45 mt-0.5">{p.desc}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <LockKeyhole size={24} className="text-ink" />
                <h2 className="mt-3 font-display text-2xl font-bold text-ink">Quyền riêng tư</h2>
                <p className="mt-1.5 text-xs text-ink/50">Chọn chế độ xem mặc định cho outfit.</p>
                <div className="mt-6 grid gap-3 sm:grid-cols-2">
                  {(
                    [
                      ['private', 'Chỉ mình tôi', 'Chỉ bạn xem được outfit.', LockKeyhole],
                      ['friends', 'Bạn bè', 'Bạn bè có thể xem outfit mới.', Users],
                    ] as const
                  ).map(([value, title, description, Icon]) => (
                    <button
                      key={value}
                      onClick={() => setDefaultVisibility(value)}
                      className={`rounded-2xl border p-4 text-left transition ${
                        defaultVisibility === value ? 'border-[#111114] bg-white ring-1 ring-[#111114]' : 'border-black/[0.08] bg-white hover:border-black/20'
                      }`}
                    >
                      <Icon size={18} className="text-ink" />
                      <span className="mt-3 block font-bold text-ink text-sm">{title}</span>
                      <span className="mt-1 block text-xs text-ink/45">{description}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <h2 className="font-display text-2xl font-bold text-ink">Quyền truy cập</h2>
                <p className="mt-1.5 text-xs text-ink/50">Chỉ sử dụng khi bạn cho phép.</p>
                <div className="mt-6 space-y-3">
                  <div className="flex gap-3.5 rounded-2xl border border-black/[0.08] bg-white p-4">
                    <Camera className="shrink-0 text-ink" size={20} />
                    <div>
                      <p className="font-bold text-xs text-ink">Camera & ảnh</p>
                      <p className="mt-0.5 text-xs text-ink/50">Chỉ mở khi bạn chọn chụp hoặc tải ảnh.</p>
                    </div>
                  </div>
                  <div className="flex gap-3.5 rounded-2xl border border-black/[0.08] bg-white p-4">
                    <Users className="shrink-0 text-ink" size={20} />
                    <div>
                      <p className="font-bold text-xs text-ink">Bạn bè & thông báo</p>
                      <p className="mt-0.5 text-xs text-ink/50">Chỉ dùng cho kết nối bạn đã chấp nhận.</p>
                    </div>
                  </div>
                </div>
                <label className="mt-4 flex items-center gap-2.5 text-xs text-ink/70">
                  <input
                    type="checkbox"
                    checked={invitePolicy === 'code'}
                    onChange={(event) => setInvitePolicy(event.target.checked ? 'code' : 'known')}
                    className="size-4 accent-[#111114]"
                  />
                  Chỉ nhận lời mời từ người có mã mời
                </label>
              </div>
            )}

            {step === 5 && (
              <div className="py-4 text-center">
                <span className="mx-auto grid size-14 place-items-center rounded-full bg-stone-100 text-ink">
                  <Check size={24} />
                </span>
                <h2 className="mt-4 font-display text-2xl font-bold text-ink">Hoàn tất!</h2>
                <p className="mt-1.5 text-xs text-ink/50">
                  {hasGarments ? 'Bắt đầu phối trang phục ngay.' : 'Thêm món đầu tiên vào tủ đồ.'}
                </p>
                <button
                  disabled={saving}
                  onClick={() => void saveAndFinish(hasGarments ? 'fitting' : 'upload')}
                  className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#111114] px-6 py-2.5 text-xs font-bold text-white transition hover:bg-black disabled:opacity-50"
                >
                  <Shirt size={15} /> {saving ? 'Đang lưu…' : hasGarments ? 'Vào phòng thử' : 'Thêm món đầu tiên'}
                </button>
              </div>
            )}

            {error && (
              <p role="alert" className="mt-5 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </p>
            )}

            {step < TOTAL_STEPS - 1 && (
              <div className="mt-8 flex items-center justify-between">
                <button
                  disabled={step === 0}
                  onClick={() => setStep((current) => current - 1)}
                  className="btn-mobile-pill inline-flex min-h-[44px] items-center gap-1 rounded-full px-4 py-2 text-sm font-bold text-ink/55 disabled:invisible"
                >
                  <ArrowLeft size={16} /> Quay lại
                </button>
                <button
                  disabled={
                    step === 1 && (username.length < 3 || (!birthDate && !snapshot.me.birthDate))
                  }
                  onClick={() => setStep((current) => current + 1)}
                  className="btn-mobile-squish btn-mobile-press inline-flex min-h-[44px] items-center gap-1 rounded-full bg-ink px-5 py-2.5 text-sm font-bold text-white disabled:opacity-40"
                >
                  Tiếp tục <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
