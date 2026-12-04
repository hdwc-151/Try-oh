import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'
import type { SocialPerson } from '../../../server/social/types'
import { socialApi } from '../../services/social-api'
import { Avatar } from '../../shared/components/Avatar'

/** Danh sách người theo dõi (tải phân trang) hoặc KOL/KOC đang theo dõi. */
export function FollowListModal({ kind, following = [], onClose }: { kind: 'followers' | 'following'; following?: SocialPerson[]; onClose: () => void }) {
  const [items, setItems] = useState<SocialPerson[]>(kind === 'following' ? following : [])
  const [next, setNext] = useState<number | null>(kind === 'followers' ? 0 : null)
  const [total, setTotal] = useState(kind === 'following' ? following.length : 0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')

  const loadMore = async (offset: number) => {
    setLoading(true)
    try {
      const page = await socialApi.followers(offset)
      setItems(current => offset === 0 ? page.items : [...current, ...page.items])
      setNext(page.nextOffset); setTotal(page.total); setError('')
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Không tải được danh sách.') } finally { setLoading(false) }
  }

  useEffect(() => { if (kind === 'followers') void loadMore(0) }, [kind])
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [onClose])

  const needle = query.trim().toLowerCase()
  const shown = needle ? items.filter(person => `${person.name} ${person.username}`.toLowerCase().includes(needle)) : items

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 backdrop-blur-sm sm:items-center sm:p-4" onClick={onClose}>
      <section role="dialog" aria-modal="true" aria-label={kind === 'followers' ? 'Người theo dõi' : 'Đang theo dõi'} onClick={event => event.stopPropagation()}
        className="flex max-h-[80dvh] w-full max-w-md flex-col rounded-t-[28px] bg-white p-5 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl sm:rounded-[28px]">
        <header className="mb-3 flex items-center justify-between">
          <h2 className="font-bold text-ink">{kind === 'followers' ? 'Người theo dõi' : 'Đang theo dõi'} · {total}</h2>
          <button autoFocus onClick={onClose} className="grid size-8 place-items-center rounded-full bg-black/[0.06] text-ink/50 hover:bg-black/10" aria-label="Đóng"><X size={15} /></button>
        </header>
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Tìm theo tên" aria-label="Tìm theo tên"
          className="mb-3 w-full rounded-xl border border-black/[0.09] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-sage-400" />
        <div className="min-h-0 flex-1 overflow-auto">
          {error && <p role="alert" className="py-3 text-center text-xs text-red-600">{error}</p>}
          {!loading && !error && shown.length === 0 && <p className="py-8 text-center text-sm text-ink/40">{needle ? 'Không tìm thấy.' : 'Chưa có ai.'}</p>}
          {shown.map(person => (
            <div key={person.id} className="flex items-center gap-3 rounded-xl px-2 py-2">
              <Avatar name={person.name} src={person.avatar} className="size-9 text-[10px]" />
              <div className="min-w-0"><p className="truncate text-sm font-semibold text-ink">{person.name}</p><p className="truncate text-xs text-ink/45">@{person.username}</p></div>
            </div>
          ))}
          {loading && <Loader2 size={20} className="mx-auto my-3 animate-spin text-ink/40" />}
          {!loading && next !== null && !needle && (
            <button onClick={() => void loadMore(next)} className="mx-auto mt-2 block rounded-full border border-black/10 px-4 py-1.5 text-xs font-semibold text-ink/60 hover:bg-black/[0.04]">Xem thêm</button>
          )}
        </div>
      </section>
    </div>
  )
}
