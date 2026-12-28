import { ExternalLink } from 'lucide-react'
import type { ReportedContent } from '../../../server/social/social-service'
import { appLocale, t } from '../../i18n'
import { appViewPaths } from '../../navigation'

const KIND_LABEL: Record<ReportedContent['kind'], string> = { post: 'Bài đăng bị báo cáo', poll: 'Bình chọn bị báo cáo', profile: 'Trang cá nhân bị báo cáo' }
const VISIBILITY_LABEL: Record<string, string> = { public: 'Công khai', friends: 'Bạn bè', groups: 'Nhóm', private: 'Riêng tư' }

/** Bỏ phần "[Bình chọn <id>]" ở đầu lý do khi đã hiện nội dung bên dưới. */
export const reportReasonWithoutSubject = (reason: string) => reason.replace(/^\[[^\]]{1,80}\]\s*/, '')

const profileHref = (userId: string) => `${appViewPaths['user-profile']}?id=${encodeURIComponent(userId)}`

function Badge({ children, tone = 'neutral' }: { children: string; tone?: 'neutral' | 'warn' }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tone === 'warn' ? 'bg-amber-50 text-amber-800' : 'bg-black/[0.05] text-ink/70'}`}>{children}</span>
}

/** Xem trước nội dung bị báo cáo trong hàng chờ kiểm duyệt: ảnh, tiêu đề/chú thích và trạng thái. */
export function ReportedContentPreview({ content, ownerId }: { content: ReportedContent; ownerId: string }) {
  const openProfile = <a href={profileHref(ownerId)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-xl border border-black/10 bg-white px-3 py-2 text-xs font-bold text-ink/70 hover:bg-black/[0.03]"><ExternalLink size={13}/>{t('Mở trang người đăng')}</a>
  if (content.state !== 'ok') {
    return <div className="mt-3 rounded-xl border border-dashed border-black/10 p-3 text-sm text-ink/65">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/65">{t(KIND_LABEL[content.kind])}</p>
      <p className="mt-1">{content.state === 'missing' ? t('Bài đã bị xoá.') : t('Bài trong báo cáo không thuộc người bị báo cáo. Hãy kiểm tra kỹ trước khi xử lý.')}</p>
    </div>
  }
  if (content.kind === 'profile') {
    return <div className="mt-3 flex items-center gap-3 rounded-xl border border-black/[0.06] bg-white p-3">
      {content.avatar ? <img src={content.avatar} alt="" className="size-12 rounded-full bg-sage-50 object-cover"/> : <span className="size-12 rounded-full bg-black/[0.05]"/>}
      <div className="min-w-0 flex-1"><p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/65">{t(KIND_LABEL.profile)}</p>{content.username && <p className="truncate text-sm font-semibold text-ink">@{content.username}</p>}</div>
      {openProfile}
    </div>
  }
  const text = content.kind === 'poll' ? content.title : content.caption
  return <div className="mt-3 rounded-xl border border-black/[0.06] bg-white p-3">
    <div className="flex flex-wrap items-center gap-2">
      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-ink/65">{t(KIND_LABEL[content.kind])}</p>
      {content.kind === 'poll'
        ? <Badge tone={content.ended ? 'warn' : 'neutral'}>{content.ended ? t('Đã kết thúc') : t('Đang diễn ra')}</Badge>
        : <>{content.hidden && <Badge tone="warn">{t('Đã ẩn')}</Badge>}<Badge>{t(VISIBILITY_LABEL[content.visibility] ?? content.visibility)}</Badge></>}
      <span className="text-xs text-ink/65">{new Date(content.createdAt).toLocaleString(appLocale())}</span>
    </div>
    {text ? <p className="mt-2 whitespace-pre-wrap text-sm text-ink">{text}</p> : <p className="mt-2 text-sm italic text-ink/65">{t('(Không có chữ)')}</p>}
    {content.imageUrls.length > 0 && <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
      {content.imageUrls.map((src, index) => <a key={`${src}-${index}`} href={src} target="_blank" rel="noopener noreferrer" title={t('Mở ảnh gốc')} className="shrink-0">
        <img src={src} alt={t('Ảnh {0}', index + 1)} loading="lazy" decoding="async" className="h-40 w-32 rounded-lg bg-sage-50 object-contain"/>
      </a>)}
    </div>}
    <div className="mt-3">{openProfile}</div>
  </div>
}
