import { useState } from 'react'
import { featureEnabled } from '../../lib/features'
import { Globe2, Lock, UserMinus, UserCheck, Users } from 'lucide-react'
import type { PollAudience, SocialPerson, SocialPoll } from '../../../server/social/types'
import { Avatar } from '../../shared/components/Avatar'
import type { Act } from './SocialPage'
import { t } from '../../i18n'

export const AUDIENCE_OPTIONS: { id: PollAudience; label: string; hint: string; Icon: typeof Users }[] = [
  { id: 'public', label: t('Công khai'), get hint() { return featureEnabled('follow') ? t('Bạn bè và người theo dõi bạn') : t('Mọi bạn bè') }, Icon: Globe2 },
  { id: 'friends', label: t('Bạn bè'), hint: t('Tất cả bạn bè'), Icon: Users },
  { id: 'friends_except', label: t('Bạn bè ngoại trừ…'), hint: t('Ẩn với vài người bạn chọn'), Icon: UserMinus },
  { id: 'specific', label: t('Bạn bè cụ thể'), hint: t('Chỉ những người bạn chọn'), Icon: UserCheck },
]

/** Lựa chọn tạo mới; 'Công khai' vẫn có trong AUDIENCE_OPTIONS để hiển thị bình chọn cũ. */
export const PICKABLE_AUDIENCES = AUDIENCE_OPTIONS.filter(option => option.id !== 'public')

export const audienceOption = (audience: PollAudience | undefined) => AUDIENCE_OPTIONS.find(option => option.id === audience) ?? AUDIENCE_OPTIONS[3]

export type AudienceValue = { audience: PollAudience; excludedIds: string[]; recipientIds: string[] }

/** Số người sẽ nhận theo lựa chọn hiện tại; `null` khi không biết trước (công khai gồm cả người theo dõi). */
export const audienceCount = (value: AudienceValue, friends: SocialPerson[]): number | null => {
  if (value.audience === 'public') return null
  if (value.audience === 'friends') return friends.length
  if (value.audience === 'friends_except') return friends.filter(friend => !value.excludedIds.includes(friend.id)).length
  return value.recipientIds.length
}

export const audienceBody = (value: AudienceValue): Record<string, unknown> => ({
  audience: value.audience,
  ...(value.audience === 'friends_except' ? { excludedIds: value.excludedIds } : {}),
  ...(value.audience === 'specific' ? { recipientIds: value.recipientIds } : {}),
})

export function AudiencePicker({ value, onChange, friends }: { value: AudienceValue; onChange: (value: AudienceValue) => void; friends: SocialPerson[] }) {
  const picking = value.audience === 'friends_except' ? 'excludedIds' : value.audience === 'specific' ? 'recipientIds' : null
  const toggle = (id: string) => {
    if (!picking) return
    const list = value[picking]
    onChange({ ...value, [picking]: list.includes(id) ? list.filter(item => item !== id) : [...list, id] })
  }
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label={t('Ai được xem bình chọn')} className="grid gap-1.5 sm:grid-cols-2">
        {PICKABLE_AUDIENCES.map(({ id, label, hint, Icon }) => {
          const active = value.audience === id
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange({ ...value, audience: id })}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-left transition ${active ? 'border-ink bg-ink/[0.04]' : 'border-black/[0.08] bg-white hover:border-black/20'}`}
            >
              <Icon size={15} className={active ? 'text-ink' : 'text-ink/50'} />
              <span className="min-w-0">
                <span className="block text-xs font-bold text-ink">{label}</span>
                <span className="block truncate text-xs text-ink/65">{hint}</span>
              </span>
            </button>
          )
        })}
      </div>
      {picking && (
        <div className="rounded-xl border border-black/[0.07] bg-black/[0.015] p-2">
          <p className="mb-1.5 px-1 text-xs font-semibold text-ink/65">{picking === 'excludedIds' ? t('Không gửi cho:') : t('Chỉ gửi cho:')}</p>
          {friends.length === 0
            ? <p className="px-1 text-xs text-ink/65">{t('Bạn cần')}{' '}<a href="/ban-be" className="font-semibold underline underline-offset-2">{t('kết bạn')}</a>{' '}{t('trước.')}</p>
            : <div className="flex max-h-40 flex-wrap gap-1.5 overflow-auto">
                {friends.map(friend => {
                  const on = value[picking].includes(friend.id)
                  return (
                    <button key={friend.id} type="button" aria-pressed={on} onClick={() => toggle(friend.id)}
                      className={`flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-2.5 text-xs font-semibold transition ${on ? (picking === 'excludedIds' ? 'border-red-300 bg-red-50 text-red-700 line-through' : 'border-ink bg-ink text-white') : 'border-black/[0.08] bg-white text-ink/65 hover:border-black/20'}`}>
                      <Avatar name={friend.name} src={friend.avatar} className="size-5 text-[7px]" />
                      {friend.name}
                    </button>
                  )
                })}
              </div>}
        </div>
      )}
    </div>
  )
}

const initialValue = (poll: SocialPoll, friends: SocialPerson[]): AudienceValue => {
  const recipients = poll.recipients.map(person => person.id)
  return {
    audience: poll.audience ?? 'specific',
    excludedIds: poll.audience === 'friends_except' ? friends.filter(friend => !recipients.includes(friend.id)).map(friend => friend.id) : [],
    recipientIds: poll.audience === 'specific' ? recipients : [],
  }
}

/** Quyền riêng tư của bình chọn: chỉ người tạo thấy nhãn và đổi được khi bình chọn còn mở. editable=false: KOL/KOC chỉ xem nhãn. */
export function PollPrivacy({ poll, owner, friends, act, editable = true }: { poll: SocialPoll; owner: boolean; friends: SocialPerson[]; act: Act; editable?: boolean }) {
  if (!owner) return null
  return <OwnerPollPrivacy poll={poll} friends={friends} act={act} editable={editable} />
}

function OwnerPollPrivacy({ poll, friends, act, editable }: { poll: SocialPoll; friends: SocialPerson[]; act: Act; editable: boolean }) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState<AudienceValue>(() => initialValue(poll, friends))
  const { label, Icon } = audienceOption(poll.audience)
  const count = audienceCount(value, friends)
  const canEdit = editable && !poll.closed
  if (!editing) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-black/[0.04] px-2.5 py-1 font-semibold text-ink/70" title={t('Quyền riêng tư')}>
          {poll.audience === 'public' ? <Icon size={12} /> : <Lock size={11} />} {label.replace('…', '')}
        </span>
        {canEdit && (
          <button type="button" onClick={() => { setValue(initialValue(poll, friends)); setEditing(true) }} className="font-semibold text-ink/65 underline-offset-2 transition hover:text-ink hover:underline">{t('Đổi quyền riêng tư')}</button>
        )}
      </div>
    )
  }
  return (
    <div className="w-full space-y-2.5">
      <p className="text-xs font-bold text-ink">{t('Ai được xem bình chọn này?')}</p>
      <AudiencePicker value={value} onChange={setValue} friends={friends} />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={count === 0}
          onClick={() => void act('poll-audience', { id: poll.id, ...audienceBody(value) }).then(ok => { if (ok) setEditing(false) })}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#16171b] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-black disabled:opacity-40"
        >{t('Lưu')}</button>
        <button type="button" onClick={() => setEditing(false)} className="rounded-full border border-black/[0.09] bg-white/70 px-3.5 py-1.5 text-xs font-semibold text-ink/70 transition hover:bg-white hover:text-ink">{t('Huỷ')}</button>
        <span className="text-xs text-ink/65">{count === null ? (featureEnabled('follow') ? t('Bạn bè và người theo dõi') : t('Mọi bạn bè')) : t('{0} người nhận', count)}{' '}{t('· Người mới được thêm sẽ nhận thông báo.')}</span>
      </div>
    </div>
  )
}
