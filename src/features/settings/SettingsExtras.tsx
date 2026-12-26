import { AlertCircle, Bell, CheckCircle2, Download, ExternalLink, Info, LifeBuoy, Loader2, MessageSquare, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { FeedbackFields } from '../support/FeedbackFields'
import { garmentApi } from '../../services/garment-api'
import { planApi } from '../../services/plan-api'
import { socialApi } from '../../services/social-api'
import { tryOnApi } from '../../services/try-on-api'
import { notificationGroupsFor, useNotificationPrefs } from '../../shared/notification-prefs'
import { appLocale, t } from '../../i18n'
import { privacyUrl, supportEmail, termsUrl } from '../../lib/support-links'

export const buttonClass = 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#111114] dark:bg-white dark:text-black dark:hover:bg-neutral-200 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40'

export type Message = { type: 'success' | 'error'; text: string } | null

export function Feedback({ message }: { message: Message }) {
  if (!message) return null
  return (
    <p role={message.type === 'error' ? 'alert' : 'status'} className={`mt-3 flex items-center gap-1.5 text-xs font-semibold ${message.type === 'success' ? 'text-emerald-700' : 'text-red-600'}`}>
      {message.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
      {message.text}
    </p>
  )
}

export function SettingsCard({ icon: Icon, title, children, className = '' }: { icon: LucideIcon; title: string; children: ReactNode; className?: string }) {
  return (
    <article className={`rounded-2xl border border-black/[0.08] bg-panel p-5 sm:p-6 ${className}`}>
      <div className="mb-4 flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-stone-100 text-ink"><Icon size={16} /></span>
        <h2 className="font-display text-sm font-bold text-ink">{title}</h2>
      </div>
      {children}
    </article>
  )
}

/** Cài đặt → Thông báo: bật/tắt từng nhóm thông báo ở chuông trên header. */
export function NotificationsSection({ role }: { role: string }) {
  const { prefs, setPref } = useNotificationPrefs()
  return (
    <section className="space-y-5">
      <SettingsCard icon={Bell} title={t('Thông báo trong app')}>
        <div className="divide-y divide-black/[0.06]">
          {notificationGroupsFor(role).map((group) => (
            <label key={group.key} className="flex cursor-pointer items-center justify-between gap-4 py-3.5">
              <span className="min-w-0">
                <span className="block text-sm font-bold text-ink">{t(group.title)}</span>
              </span>
              <input
                type="checkbox"
                role="switch"
                checked={prefs[group.key]}
                onChange={(event) => setPref(group.key, event.target.checked)}
                className="peer sr-only"
              />
              <span aria-hidden="true" className="relative h-6 w-11 shrink-0 rounded-full bg-black/15 transition-colors after:absolute after:left-0.5 after:top-0.5 after:size-5 after:rounded-full after:bg-white after:shadow after:transition-transform peer-checked:bg-[#6E4BF2] peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-[#6E4BF2]/40 dark:bg-white/20" />
            </label>
          ))}
        </div>
      </SettingsCard>
    </section>
  )
}

/** Gom dữ liệu của chính người dùng từ các API sẵn có (không gồm dữ liệu riêng của người khác). */
async function buildExport(email: string) {
  const [social, garments, outfits, plans] = await Promise.all([
    socialApi.snapshot({ force: true }),
    garmentApi.list({ force: true }),
    tryOnApi.listOutfits({ force: true }),
    planApi.get(),
  ])
  const me = social.me
  const person = (p: { id: string; name: string; username?: string }) => ({ id: p.id, name: p.name, username: p.username })
  return {
    exportedAt: new Date().toISOString(),
    app: 'Try-oh',
    account: { email, plan: plans.current.planName },
    profile: {
      id: me.id,
      name: me.name,
      username: me.username,
      birthDate: me.birthDate,
      invitePolicy: me.invitePolicy,
      defaultVisibility: me.defaultVisibility,
      profileVisibility: me.profileVisibility,
    },
    friends: social.friends.map(person),
    blocked: social.blocked.map(person),
    groups: social.groups,
    outfitSharing: social.policies,
    myPolls: social.polls.filter((poll) => poll.owner.id === me.id),
    myPosts: social.posts.filter((post) => post.owner.id === me.id),
    garments,
    outfits,
  }
}

/** Cài đặt → Dữ liệu: tải về một tệp JSON chứa dữ liệu của tài khoản. */
export function DataSection({ email }: { email: string }) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message>(null)

  const download = async () => {
    setBusy(true)
    setMessage(null)
    try {
      const data = await buildExport(email)
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `fitsy-du-lieu-${new Date().toISOString().slice(0, 10)}.json`
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMessage({ type: 'success', text: t('Đã tải tệp gồm {0} món đồ và {1} outfit.', data.garments.length, data.outfits.length) })
    } catch (cause) {
      setMessage({ type: 'error', text: cause instanceof Error ? cause.message : t('Không thể xuất dữ liệu.') })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="space-y-5">
      <SettingsCard icon={Download} title={t('Tải dữ liệu của bạn')}>
        <p className="text-xs leading-relaxed text-ink/70">{t('Tạo một tệp JSON gồm hồ sơ, tủ đồ, outfit đã lưu, bạn bè, nhóm, bình chọn và bài đăng của bạn. Ảnh được ghi dưới dạng đường dẫn, không đính kèm trong tệp.')}</p>
        <Feedback message={message} />
        <button type="button" onClick={() => void download()} disabled={busy} className={`${buttonClass} mt-4`}>
          {busy ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}{' '}{t('Tải tệp dữ liệu')}</button>
      </SettingsCard>
    </section>
  )
}

const appVersion = typeof __APP_VERSION__ === 'undefined' ? 'dev' : __APP_VERSION__
const buildTime = typeof __BUILD_TIME__ === 'undefined' ? null : __BUILD_TIME__

/** Gửi phản hồi cho đội hỗ trợ: máy chủ chuyển thành email gửi tới hộp thư hỗ trợ. */
export function FeedbackForm({ className = '' }: { className?: string }) {
  return (
    <SettingsCard icon={MessageSquare} title={t('Gửi phản hồi')} className={className}>
      <FeedbackFields />
    </SettingsCard>
  )
}

/** Cài đặt → Giới thiệu: phiên bản và liên kết hỗ trợ/pháp lý (lấy từ biến môi trường). */
export function AboutSection() {
  const links = [
    privacyUrl ? { key: 'privacy', label: t('Chính sách quyền riêng tư'), href: privacyUrl, external: true } : null,
    termsUrl ? { key: 'terms', label: t('Điều khoản sử dụng'), href: termsUrl, external: true } : null,
    supportEmail ? {
      key: 'support',
      label: t('Liên hệ hỗ trợ'),
      href: `mailto:${supportEmail}?subject=${encodeURIComponent(t('Hỗ trợ Try-oh (bản {0})', appVersion))}`,
      external: false,
    } : null,
  ].filter((link) => link !== null)

  return (
    <section className="grid gap-5 lg:grid-cols-2">
      <FeedbackForm className="lg:col-span-2" />
      <SettingsCard icon={Info} title={t('Phiên bản')}>
        <dl className="space-y-2 text-sm">
          <div className="flex justify-between gap-4"><dt className="text-ink/70">{t('Phiên bản')}</dt><dd className="font-semibold text-ink">{appVersion}</dd></div>
          {buildTime && <div className="flex justify-between gap-4"><dt className="text-ink/70">{t('Bản dựng')}</dt><dd className="font-semibold text-ink">{new Date(buildTime).toLocaleString(appLocale())}</dd></div>}
        </dl>
      </SettingsCard>
      {links.length > 0 && (
        <SettingsCard icon={LifeBuoy} title={t('Hỗ trợ và pháp lý')}>
          <ul className="divide-y divide-black/[0.06]">
            {links.map((link) => (
              <li key={link.key}>
                <a href={link.href} {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})} className="flex min-h-[44px] items-center justify-between gap-3 py-2 text-sm font-bold text-ink transition hover:text-[#6E4BF2]">
                  {link.label}
                  <ExternalLink size={14} className="text-ink/50" aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
        </SettingsCard>
      )}
    </section>
  )
}
