import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Ban, EyeOff, Flag, Loader2, MoreHorizontal, Trash2, X } from 'lucide-react'
import { ConfirmDialog } from '../../shared/components/ConfirmDialog'
import { REPORT_REASONS, reportReasonText, type ReportReason, type ReportSubject } from '../../shared/social/moderation'
import type { Act } from './SocialPage'
import { t } from '../../i18n'

type Props = {
  /** Chủ nội dung (người bị báo cáo/chặn). */
  ownerId: string
  ownerName: string
  me: string
  subject: ReportSubject
  act: Act
  /** Chỉ chủ bài: xoá (luôn hỏi lại trước khi xoá). */
  onDelete?: () => Promise<unknown> | void
  deleteLabel?: string
  /** Báo kết quả (đã chặn, đã báo cáo) ở cấp trang: sau khi chặn, bài biến mất cùng menu này. */
  onNotice?: (text: string) => void
  /** Sau khi chặn thành công (vd. trang cá nhân: quay lại vì không còn xem được). */
  onBlocked?: () => void
  /** Có (bài trên bảng tin): thêm mục "Ẩn bài đăng"; gọi sau khi ẩn xong để hiện nút hoàn tác. */
  onHidden?: (postId: string) => void
  className?: string
  /** Ghi đè kiểu nút "…" (vd. nút nổi trên ảnh). */
  buttonClassName?: string
  /** Mục thêm ở đầu menu (vd. sao chép liên kết, kết thúc bình chọn); trả về chuỗi thì hiện thành dòng báo. */
  extraItems?: MenuItem[]
}

export type MenuItem = { label: string; icon: ReactNode; onSelect: () => void | string | Promise<void | string> }

/**
 * Nút "…" trên bài đăng, bình chọn hay trang cá nhân. Chủ nội dung: Xoá (có xác nhận).
 * Người khác: Báo cáo (chọn lý do, gửi cho admin) và Chặn (có xác nhận).
 */
export function ModerationMenu({ ownerId, ownerName, me, subject, act, onDelete, deleteLabel, onNotice, onBlocked, onHidden, className = '', buttonClassName, extraItems = [] }: Props) {
  const [open, setOpen] = useState(false)
  const [dialog, setDialog] = useState<'report' | 'block' | 'delete' | null>(null)
  const [busy, setBusy] = useState(false)
  const [localNotice, setLocalNotice] = useState('')
  const notice = localNotice
  const setNotice = (text: string) => (onNotice ? onNotice(text) : setLocalNotice(text))
  const wrapper = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  // Menu và dòng báo nằm trong portal, đặt cố định theo nút "…", để không bị khung thẻ (overflow-hidden,
  // bo góc) cắt mất. Không đủ chỗ phía dưới thì lật lên trên nút.
  const [place, setPlace] = useState<CSSProperties>({})
  const isOwner = ownerId === me
  const floating = open || Boolean(notice)

  useLayoutEffect(() => {
    if (!floating) return
    const position = () => {
      const button = wrapper.current?.getBoundingClientRect()
      if (!button) return
      const height = menu.current?.offsetHeight ?? 0
      const right = Math.max(8, window.innerWidth - button.right)
      setPlace(button.bottom + 4 + height > window.innerHeight - 8 && button.top - 4 - height >= 8
        ? { position: 'fixed', right, bottom: window.innerHeight - button.top + 4 }
        : { position: 'fixed', right, top: button.bottom + 4 })
    }
    position()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => { window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true) }
  }, [floating, open])

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !wrapper.current?.contains(event.target as Node) && !menu.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', close) }
  }, [open])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setLocalNotice(''), 4_000)
    return () => window.clearTimeout(timer)
  }, [notice])

  if (isOwner && !onDelete && !extraItems.length) return null
  const choose = (next: typeof dialog) => { setOpen(false); setDialog(next) }
  const item = 'flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold hover:bg-black/[0.05]'

  // Lớp "relative" mặc định đè lên "absolute" truyền vào (cùng thuộc tính position, Tailwind xếp relative sau),
  // khiến nút "…" rơi ra ngoài thẻ, nằm ở góc trái bên dưới. Chỉ thêm relative khi nơi gọi chưa tự đặt vị trí.
  const positioned = /(^|\s)(absolute|fixed|sticky)(\s|$)/.test(className)
  return <div ref={wrapper} className={`${positioned ? '' : 'relative '}${className}`}>
    <button type="button" onClick={() => setOpen(value => !value)} aria-haspopup="menu" aria-expanded={open} aria-label={t('Tuỳ chọn khác')} className={buttonClassName ?? 'grid size-9 place-items-center rounded-full text-ink/60 hover:bg-black/[0.05] hover:text-ink'}>
      <MoreHorizontal size={18}/>
    </button>
    {open && createPortal(<div ref={menu} role="menu" style={place} className="z-[95] w-56 rounded-2xl border border-black/[0.08] bg-white p-1.5 text-ink shadow-xl">
      {extraItems.map(entry => <button key={entry.label} type="button" role="menuitem" onClick={async () => {
        setOpen(false)
        const text = await entry.onSelect()
        if (text) setNotice(text)
      }} className={item}>{entry.icon}{entry.label}</button>)}
      {isOwner
        ? onDelete && <button type="button" role="menuitem" onClick={() => choose('delete')} className={`${item} text-red-600 hover:bg-red-50`}><Trash2 size={16}/>{deleteLabel ?? t('Xoá bài đăng')}</button>
        : <>
            {onHidden && subject.kind === 'post' && subject.id && <button type="button" role="menuitem" onClick={async () => {
              setOpen(false)
              if (await act('post-hide', { id: subject.id })) onHidden(subject.id!)
            }} className={item}><EyeOff size={16}/>{t('Ẩn bài đăng')}</button>}
            <button type="button" role="menuitem" onClick={() => choose('report')} className={item}><Flag size={16}/>{t('Báo cáo')}</button>
            <button type="button" role="menuitem" onClick={() => choose('block')} className={`${item} text-red-600 hover:bg-red-50`}><Ban size={16}/>{t('Chặn {0}', ownerName)}</button>
          </>}
    </div>, document.body)}
    {notice && createPortal(<p role="status" style={place} className="z-[95] w-60 rounded-2xl bg-[#16171b] px-4 py-3 text-xs font-semibold text-white shadow-xl">{notice}</p>, document.body)}

    <ConfirmDialog
      open={dialog === 'delete'}
      title={deleteLabel ?? t('Xoá bài đăng')}
      description={t('Bài và ảnh trong bài sẽ bị xoá vĩnh viễn, không khôi phục được.')}
      isBusy={busy}
      onCancel={() => setDialog(null)}
      onConfirm={async () => {
        setBusy(true)
        try { await onDelete?.() } finally { setBusy(false); setDialog(null) }
      }}
    />
    <ConfirmDialog
      open={dialog === 'block'}
      title={t('Chặn {0}?', ownerName)}
      description={t('Hai bạn sẽ không còn là bạn bè và không thấy bài đăng, bình chọn hay trang cá nhân của nhau. Bạn có thể bỏ chặn trong Cài đặt.')}
      confirmLabel={t('Chặn')}
      isBusy={busy}
      onCancel={() => setDialog(null)}
      onConfirm={async () => {
        setBusy(true)
        const ok = await act('block', { targetId: ownerId })
        setBusy(false)
        setDialog(null)
        if (ok) { setNotice(t('Đã chặn {0}.', ownerName)); onBlocked?.() }
      }}
    />
    {dialog === 'report' && <ReportDialog
      ownerName={ownerName}
      onCancel={() => setDialog(null)}
      onSubmit={async (reason, detail, alsoBlock) => {
        const ok = await act('report', { targetId: ownerId, reason: reportReasonText(reason, subject, detail), ...(subject.kind === 'post' && subject.id ? { postId: subject.id } : {}), ...(subject.kind === 'poll' && subject.id ? { pollId: subject.id } : {}) })
        if (!ok) return false
        const blocked = alsoBlock && await act('block', { targetId: ownerId })
        setDialog(null)
        setNotice(t('Cảm ơn bạn. Fitsy sẽ xem xét báo cáo này.'))
        if (blocked) onBlocked?.()
        return true
      }}
    />}
  </div>
}

function ReportDialog({ ownerName, onCancel, onSubmit }: {
  ownerName: string
  onCancel: () => void
  onSubmit: (reason: ReportReason, detail: string, alsoBlock: boolean) => Promise<boolean>
}) {
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [detail, setDetail] = useState('')
  const [alsoBlock, setAlsoBlock] = useState(false)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onCancel() }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [busy, onCancel])

  return createPortal(<div className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-3 backdrop-blur-md" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onCancel() }}>
    <section role="dialog" aria-modal="true" aria-labelledby="report-title" className="w-full max-w-md rounded-[28px] bg-white p-5 shadow-2xl sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h2 id="report-title" className="font-display text-lg font-bold">{t('Báo cáo nội dung')}</h2>
          <p className="mt-1 text-xs text-ink/65">{t('{0} sẽ không biết ai đã báo cáo.', ownerName)}</p>
        </div>
        <button type="button" onClick={onCancel} disabled={busy} className="grid size-9 place-items-center rounded-full bg-black/[0.05]" aria-label={t('Đóng')}><X size={18}/></button>
      </div>
      <fieldset className="space-y-2">
        <legend className="sr-only">{t('Lý do báo cáo')}</legend>
        {REPORT_REASONS.map(value => <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold ${reason === value ? 'border-ink bg-black/[0.03]' : 'border-black/10'}`}>
          <input type="radio" name="report-reason" checked={reason === value} onChange={() => setReason(value)}/>
          {t(value)}
        </label>)}
      </fieldset>
      <label className="mt-3 block text-xs font-semibold text-ink/70">{t('Thêm chi tiết (không bắt buộc)')}
        <textarea value={detail} onChange={event => setDetail(event.target.value)} maxLength={800} rows={2} className="mt-1 w-full resize-none rounded-2xl border border-black/10 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-sage-400"/>
      </label>
      <label className="mt-3 flex cursor-pointer items-center gap-2 text-sm font-semibold">
        <input type="checkbox" checked={alsoBlock} onChange={event => setAlsoBlock(event.target.checked)}/>
        {t('Chặn luôn {0}', ownerName)}
      </label>
      <button type="button" disabled={!reason || busy} onClick={async () => {
        if (!reason) return
        setBusy(true)
        try { await onSubmit(reason, detail, alsoBlock) } finally { setBusy(false) }
      }} className="mt-5 flex w-full items-center justify-center gap-2 rounded-2xl bg-[#16171b] px-5 py-3 text-sm font-bold text-white disabled:opacity-40">
        {busy && <Loader2 size={16} className="animate-spin"/>}{t('Gửi báo cáo')}
      </button>
    </section>
  </div>, document.body)
}
