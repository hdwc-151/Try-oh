import { ArrowLeft } from 'lucide-react'
import { useEffect } from 'react'
import { BrandMark } from '../../shared/components/BrandMark'
import { appLanguage, t } from '../../i18n'
import { supportEmail } from '../../lib/support-links'

/*
 * Trang Chính sách quyền riêng tư và Điều khoản sử dụng ngay trong app (T10). Google cần hai trang này
 * khi xác minh màn đăng nhập OAuth. Nội dung là bản khởi đầu mô tả đúng cách app đang xử lý dữ liệu;
 * nên nhờ người có chuyên môn pháp lý rà lại trước khi gửi Google xác minh.
 */

export { LEGAL_PATHS, resolveLegalPage, type LegalPageKind } from '../../lib/legal-paths'
import type { LegalPageKind } from '../../lib/legal-paths'

type Section = { heading: string; body: string[] }
type Doc = { title: string; updated: string; sections: Section[] }

const contact = (language: 'vi' | 'en') => supportEmail
  ? (language === 'vi' ? `Liên hệ: ${supportEmail}.` : `Contact: ${supportEmail}.`)
  : (language === 'vi' ? 'Liên hệ qua mục Liên hệ trên trang chủ.' : 'Contact us through the Contact form on the home page.')

const privacy = (language: 'vi' | 'en'): Doc => language === 'vi' ? {
  title: 'Chính sách quyền riêng tư',
  updated: 'Cập nhật ngày 14/12/2026',
  sections: [
    { heading: 'Dữ liệu chúng tôi thu thập', body: [
      'Thông tin tài khoản: email, tên hiển thị, username, ngày sinh (nếu bạn nhập) và ảnh đại diện.',
      'Ảnh bạn tải lên: ảnh toàn thân, ảnh món đồ và ảnh bài đăng; ảnh thử đồ do AI tạo ra từ các ảnh này.',
      'Nội dung trên mạng xã hội của app: bài đăng, bình chọn, bạn bè, nhóm, báo cáo.',
      'Thông tin thanh toán: gói đã mua, số tiền, mã giao dịch. Chúng tôi không lưu số thẻ hay tài khoản ngân hàng.',
      'Dữ liệu kỹ thuật: thời điểm hoạt động gần nhất và nhật ký lỗi để vận hành và sửa lỗi.',
    ] },
    { heading: 'Cách chúng tôi dùng dữ liệu', body: [
      'Để tạo ảnh thử đồ, phân tích tủ đồ (chỉ khi bạn đồng ý) và gợi ý phối đồ.',
      'Để hiển thị nội dung cho đúng người theo quyền riêng tư bạn chọn.',
      'Để xử lý thanh toán, chống lạm dụng và hỗ trợ khi bạn liên hệ.',
      'Chúng tôi không bán dữ liệu cá nhân và không dùng ảnh của bạn để quảng cáo.',
    ] },
    { heading: 'Bên xử lý dữ liệu thay chúng tôi', body: [
      'Hạ tầng lưu trữ và máy chủ (cơ sở dữ liệu, lưu ảnh, máy chủ web).',
      'Nhà cung cấp mô hình AI tạo ảnh và phân tích ảnh: ảnh được gửi tới họ chỉ để xử lý yêu cầu của bạn.',
      'Cổng thanh toán (payOS, MoMo) khi bạn mua gói, và Google khi bạn đăng nhập bằng Google.',
    ] },
    { heading: 'Lưu trữ và xoá', body: [
      'Dữ liệu được giữ trong thời gian tài khoản còn hoạt động. Bạn có thể xoá từng ảnh, món đồ, bộ đồ hoặc bài đăng bất cứ lúc nào.',
      'Khi bạn xoá tài khoản, hồ sơ, ảnh, tủ đồ và nội dung đã đăng bị xoá. Giao dịch thanh toán và lịch sử lượt tạo ảnh được giữ ở dạng ẩn danh theo yêu cầu kế toán.',
    ] },
    { heading: 'Quyền của bạn', body: [
      'Bạn có thể xem, sửa, tải về và xoá dữ liệu của mình trong phần Cài đặt, hoặc liên hệ để được hỗ trợ.',
      contact('vi'),
    ] },
  ],
} : {
  title: 'Privacy Policy',
  updated: 'Updated December 14, 2026',
  sections: [
    { heading: 'Data we collect', body: [
      'Account details: email, display name, username, date of birth (if you enter it) and profile photo.',
      'Photos you upload: full-body photos, garment photos and post photos, plus the AI try-on images made from them.',
      'Your content in the app: posts, polls, friends, groups and reports.',
      'Payment details: the plan you bought, the amount and the transaction reference. We never store card or bank account numbers.',
      'Technical data: when you were last active and error logs, to run and fix the service.',
    ] },
    { heading: 'How we use it', body: [
      'To create try-on images, analyse your wardrobe (only with your consent) and suggest outfits.',
      'To show your content only to the people your privacy settings allow.',
      'To process payments, prevent abuse and help you when you contact us.',
      'We do not sell personal data and do not use your photos for advertising.',
    ] },
    { heading: 'Who processes data for us', body: [
      'Hosting and storage providers (database, image storage, web servers).',
      'AI image generation and analysis providers: photos are sent to them only to handle your request.',
      'Payment gateways (payOS, MoMo) when you buy a plan, and Google when you sign in with Google.',
    ] },
    { heading: 'Retention and deletion', body: [
      'We keep data while your account is active. You can delete any photo, garment, outfit or post at any time.',
      'When you delete your account, your profile, photos, wardrobe and posts are deleted. Payment records and image-credit history are kept anonymised for accounting.',
    ] },
    { heading: 'Your rights', body: [
      'You can view, edit, download and delete your data in Settings, or contact us for help.',
      contact('en'),
    ] },
  ],
}

const terms = (language: 'vi' | 'en'): Doc => language === 'vi' ? {
  title: 'Điều khoản sử dụng',
  updated: 'Cập nhật ngày 14/12/2026',
  sections: [
    { heading: 'Tài khoản', body: [
      'Bạn chịu trách nhiệm giữ an toàn tài khoản và mọi hoạt động diễn ra trong tài khoản.',
      'Thông tin bạn cung cấp khi đăng ký cần chính xác.',
    ] },
    { heading: 'Ảnh và nội dung của bạn', body: [
      'Chỉ tải lên ảnh của chính bạn hoặc ảnh bạn có quyền sử dụng. Không tải ảnh người khác khi chưa có sự đồng ý của họ.',
      'Bạn vẫn sở hữu nội dung của mình. Bạn cho phép chúng tôi lưu trữ và xử lý nội dung đó để cung cấp dịch vụ.',
      'Không đăng nội dung khiêu dâm, bạo lực, xúc phạm, vi phạm pháp luật hoặc quyền của người khác. Nội dung vi phạm có thể bị ẩn hoặc xoá.',
    ] },
    { heading: 'Ảnh do AI tạo', body: [
      'Ảnh thử đồ là hình minh hoạ do AI tạo, có thể không đúng hoàn toàn về dáng, màu hay kích cỡ thật của sản phẩm.',
    ] },
    { heading: 'Gói trả phí và lượt tạo ảnh', body: [
      'Giá, thời hạn và số lượt của từng gói được hiển thị trước khi thanh toán. Lượt tạo ảnh không quy đổi thành tiền.',
      'Lượt tạo ảnh bị lỗi do hệ thống được hoàn tự động.',
    ] },
    { heading: 'Liên kết mua hàng', body: [
      'Một số liên kết sản phẩm là liên kết tiếp thị liên kết. Việc mua hàng diễn ra trên trang của bên bán.',
    ] },
    { heading: 'Chấm dứt', body: [
      'Bạn có thể xoá tài khoản bất cứ lúc nào trong Cài đặt. Chúng tôi có thể tạm khoá tài khoản vi phạm điều khoản.',
      contact('vi'),
    ] },
  ],
} : {
  title: 'Terms of Service',
  updated: 'Updated December 14, 2026',
  sections: [
    { heading: 'Your account', body: [
      'You are responsible for keeping your account secure and for activity in it.',
      'The details you give when signing up must be accurate.',
    ] },
    { heading: 'Your photos and content', body: [
      'Only upload photos of yourself or photos you have the right to use. Do not upload photos of other people without their consent.',
      'You keep ownership of your content. You allow us to store and process it to provide the service.',
      'Do not post sexual, violent, abusive or illegal content, or content that infringes other people’s rights. Such content may be hidden or removed.',
    ] },
    { heading: 'AI-generated images', body: [
      'Try-on images are AI illustrations and may not exactly match a product’s real fit, colour or size.',
    ] },
    { heading: 'Paid plans and image credits', body: [
      'Each plan’s price, duration and credits are shown before you pay. Image credits cannot be exchanged for money.',
      'Credits for images that fail because of a system error are refunded automatically.',
    ] },
    { heading: 'Shopping links', body: [
      'Some product links are affiliate links. Purchases happen on the seller’s site.',
    ] },
    { heading: 'Ending the service', body: [
      'You can delete your account at any time in Settings. We may suspend accounts that break these terms.',
      contact('en'),
    ] },
  ],
}

export function LegalPage({ kind, onBack }: { kind: LegalPageKind; onBack: () => void }) {
  const doc = (kind === 'privacy' ? privacy : terms)(appLanguage() === 'en' ? 'en' : 'vi')
  useEffect(() => { document.title = `${doc.title} · Fitsy` }, [doc.title])
  return (
    <main className="min-h-[100dvh] bg-canvas px-5 py-10 text-ink">
      <article className="mx-auto max-w-2xl">
        <button type="button" onClick={onBack} className="inline-flex min-h-[44px] items-center gap-2 text-sm font-bold text-ink/70 hover:text-ink"><ArrowLeft size={16} />{t('Về trang chủ')}</button>
        {/* Khối riêng để logo nằm dưới nút quay lại, không đứng cùng dòng và đè lên chữ. */}
        <div className="mt-6"><BrandMark className="size-10" label="Fitsy" /></div>
        <h1 className="mt-4 font-display text-3xl font-bold">{doc.title}</h1>
        <p className="mt-1 text-xs text-ink/65">{doc.updated}</p>
        {doc.sections.map(section => (
          <section key={section.heading} className="mt-8">
            <h2 className="text-lg font-bold">{section.heading}</h2>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-ink/75">
              {section.body.map(line => <li key={line}>{line}</li>)}
            </ul>
          </section>
        ))}
      </article>
    </main>
  )
}

/** Trang 404 cho đường dẫn không tồn tại (T9, L19). */
export function NotFoundPage({ onHome, homeLabel }: { onHome: () => void; homeLabel?: string }) {
  useEffect(() => { document.title = `${t('Không tìm thấy trang')} · Fitsy` }, [])
  return (
    <main className="grid min-h-[100dvh] place-items-center bg-canvas px-5 text-center text-ink">
      <div>
        <BrandMark className="mx-auto size-12" label="Fitsy" />
        <p className="mt-6 text-5xl font-bold text-ink/65">404</p>
        <h1 className="mt-2 font-display text-2xl font-bold">{t('Không tìm thấy trang')}</h1>
        <p className="mt-2 text-sm text-ink/70">{t('Đường dẫn này không tồn tại hoặc đã bị xoá.')}</p>
        <button type="button" onClick={onHome} className="mt-6 inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-ink px-5 py-3 text-sm font-bold text-white hover:bg-black">{homeLabel ?? t('Về trang chủ')}</button>
      </div>
    </main>
  )
}
