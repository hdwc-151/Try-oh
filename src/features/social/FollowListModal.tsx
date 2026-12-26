import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import type { SocialPerson } from '../../../server/social/types'
import { Avatar } from '../../shared/components/Avatar'
import { usernameHandle } from '../../shared/social/username'
import { t } from '../../i18n'

/** KOL/KOC đang theo dõi. Không có danh sách người theo dõi. */
export function FollowListModal({ following = [], onClose }: { following?: SocialPerson[]; onClose: () => void }) {
  const [query, setQuery] = useState('')

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  const needle = query.trim().toLowerCase()
  const shown = needle ? following.filter(person => `${person.name} ${person.username}`.toLowerCase().includes(needle)) : following

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={t('Đang theo dõi')} onClick={event => event.stopPropagation()}
        className="flex max-h-[80dvh] w-full max-w-md flex-col rounded-t-[28px] bg-white p-5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px]">
        <header className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-ink">{t('Đang theo dõi ·')}{' '}{following.length}</h2>
          <button autoFocus onClick={onClose} className="grid size-8 place-items-center rounded-full bg-black/[0.06] text-ink/60 hover:bg-black/10" aria-label={t('Đóng')}><X size={15} /></button>
        </header>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder={t('Tìm theo tên')} aria-label={t('Tìm theo tên')}
          className="mb-3 w-full rounded-xl border border-black/[0.09] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sage-400" />
        <div className="min-h-0 flex-1 overflow-auto">
          {shown.length === 0 && <p className="py-8 text-center text-sm text-ink/65">{needle ? t('Không tìm thấy.') : t('Chưa có ai.')}</p>}
          {shown.map(person => (
            <div key={person.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
              <Avatar name={person.name} src={person.avatar} className="size-9 text-[10px]" />
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{person.name}</p>{usernameHandle(person.username) && <p className="truncate text-xs text-ink/65">{usernameHandle(person.username)}</p>}</div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
