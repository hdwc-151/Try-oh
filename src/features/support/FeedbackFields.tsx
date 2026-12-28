import { AlertCircle, CheckCircle2, Loader2, Send } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { feedbackApi, type FeedbackCategory } from '../../services/feedback-api'
import { t } from '../../i18n'

const appVersion = typeof __APP_VERSION__ === 'undefined' ? 'dev' : __APP_VERSION__

const CATEGORIES: { id: FeedbackCategory; label: () => string }[] = [
  { id: 'bug', label: () => t('Báo lỗi') },
  { id: 'idea', label: () => t('Góp ý') },
  { id: 'question', label: () => t('Câu hỏi') },
  { id: 'other', label: () => t('Khác') },
]

type Result = { type: 'success' | 'error'; text: string } | null

/**
 * Form gửi phản hồi dùng chung: trong Cài đặt (đã đăng nhập) và ở trang chủ (`guest`,
 * bắt buộc nhập email để đội hỗ trợ trả lời). Màu theo biến CSS của chỗ đặt nó.
 */
export function FeedbackFields({ guest = false }: { guest?: boolean }) {
  const [category, setCategory] = useState<FeedbackCategory>('bug')
  const [text, setText] = useState('')
  const [contact, setContact] = useState('')
  const [trap, setTrap] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (text.trim().length < 10) {
      setResult({ type: 'error', text: t('Hãy mô tả chi tiết hơn một chút (ít nhất 10 ký tự).') })
      return
    }
    if (guest && !contact.trim()) {
      setResult({ type: 'error', text: t('Hãy nhập email để đội hỗ trợ trả lời bạn.') })
      return
    }
    setBusy(true)
    setResult(null)
    try {
      await feedbackApi.send({ category, message: text, contactEmail: contact.trim() || undefined, appVersion, guest, website: trap })
      setText('')
      setResult({ type: 'success', text: t('Đã gửi! Đội hỗ trợ sẽ trả lời qua email của bạn.') })
    } catch (cause) {
      setResult({ type: 'error', text: cause instanceof Error ? cause.message : t('Chưa gửi được phản hồi. Vui lòng thử lại sau.') })
    } finally {
      setBusy(false)
    }
  }

  const field = 'w-full rounded-xl border border-black/[0.12] bg-transparent px-3.5 text-sm text-inherit outline-none transition placeholder:opacity-45 focus:border-black/45 dark:border-white/20 dark:focus:border-white/50'

  return (
    <form onSubmit={(event) => void submit(event)} className="relative space-y-3">
      <div role="radiogroup" aria-label={t('Loại phản hồi')} className="flex flex-wrap gap-2">
        {CATEGORIES.map((item) => (
          <button key={item.id} type="button" role="radio" aria-checked={category === item.id} onClick={() => setCategory(item.id)}
            className={`min-h-[36px] rounded-full border px-3.5 text-xs font-bold transition ${category === item.id ? 'border-[#111114] bg-[#111114] text-white dark:border-white dark:bg-white dark:text-black' : 'border-black/[0.12] opacity-75 hover:opacity-100 dark:border-white/25'}`}>
            {item.label()}
          </button>
        ))}
      </div>
      {/* L5: nhãn hiện rõ, không chỉ dựa vào placeholder. */}
      <label className="block text-xs font-bold opacity-80">{t('Nội dung phản hồi')}
        <textarea value={text} onChange={(event) => setText(event.target.value)} rows={5} maxLength={4000}
          placeholder={t('Bạn gặp vấn đề gì, hoặc muốn Fitsy tốt hơn ở điểm nào?')}
          className={`${field} mt-1.5 resize-y py-3 font-normal`} />
      </label>
      <label className="block text-xs font-bold opacity-80">{guest ? t('Email của bạn') : t('Email liên hệ (không bắt buộc)')}
        <input type="email" value={contact} onChange={(event) => setContact(event.target.value)} maxLength={200} required={guest}
          placeholder={guest ? t('ban@example.com') : t('Email liên hệ khác email tài khoản (không bắt buộc)')}
          className={`${field} mt-1.5 min-h-[44px] font-normal`} />
      </label>
      {/* Ô bẫy cho bot: người dùng thật không thấy, không tab tới, trình đọc màn hình bỏ qua cả khối. */}
      <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden opacity-0">
        <input type="text" tabIndex={-1} autoComplete="off" value={trap} onChange={(event) => setTrap(event.target.value)} />
      </div>
      {result && (
        <p role={result.type === 'error' ? 'alert' : 'status'} className={`flex items-center gap-1.5 text-xs font-semibold ${result.type === 'success' ? 'text-emerald-600' : 'text-red-500'}`}>
          {result.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
          {result.text}
        </p>
      )}
      <button type="submit" disabled={busy}
        className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#111114] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-black disabled:cursor-not-allowed disabled:opacity-40 dark:bg-white dark:text-black dark:hover:bg-neutral-200">
        {busy ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}{' '}{t('Gửi phản hồi')}
      </button>
    </form>
  )
}
