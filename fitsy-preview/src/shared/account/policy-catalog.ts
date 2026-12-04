import type { WardrobeLanguage } from '../wardrobe/ui-language'

export const policyTopics = ['data', 'shopping', 'account', 'partners'] as const
export type PolicyTopic = typeof policyTopics[number]
export const isPolicyTopic = (value: unknown): value is PolicyTopic =>
  typeof value === 'string' && policyTopics.some(topic => topic === value)

type PolicyEntry = { title: string; points: readonly string[] }
type PolicyCopy = {
  title: string; intro: string; home: string; partners: string; readMore: string
  topics: Record<PolicyTopic, PolicyEntry>
}

export const policyCopy = {
  vi: {
    title: 'Chính sách Fitsy', intro: 'Tìm hiểu cách Fitsy xử lý dữ liệu, hỗ trợ tài khoản và giới thiệu sản phẩm.',
    home: 'Trang giới thiệu', partners: 'Dành cho đối tác', readMore: 'Đọc chính sách',
    topics: {
      data: { title: 'Quyền riêng tư và dữ liệu', points: [
        'Tủ đồ và bộ phối được lưu cùng tài khoản. Bạn có thể quản lý người xem hồ sơ và cách chia sẻ bộ phối trong Cài đặt.',
        'Khi bạn yêu cầu nhận diện hoặc thử đồ, ảnh liên quan có thể được xử lý bởi dịch vụ AI mà Fitsy sử dụng. Ảnh mô phỏng giúp hình dung cách phối. Hãy đối chiếu số đo và bảng kích cỡ của nhà bán trước khi mua.',
      ] },
      shopping: { title: 'Mua sắm và gói Fitsy', points: [
        'Giá sản phẩm trên Fitsy là giá tham khảo. Nơi bán hiển thị giá cuối, phí giao, thời gian giao và điều kiện đổi trả. Fitsy có thể nhận hoa hồng từ liên kết tiếp thị.',
        'Xem giá, thời hạn và quyền lợi tại mục Gói đăng ký. Với chuyển khoản trực tiếp, trạng thái đơn trong Fitsy cập nhật sau khi giao dịch được đối chiếu.',
      ] },
      account: { title: 'Tài khoản và hỗ trợ', points: [
        'Vào Cài đặt để thay đổi hồ sơ, quyền hiển thị hoặc xóa tài khoản sau khi xác nhận. Hồ sơ giao dịch thuộc diện phải lưu được xử lý theo yêu cầu lưu trữ.',
        'Trong Chăm sóc khách hàng, chọn chủ đề và sao chép yêu cầu. Khi hỏi về giao dịch, ghi mã đơn và giữ kín mật khẩu, mã xác thực.',
      ] },
      partners: { title: 'Đối tác và nội dung tài trợ', points: [
        'Thông tin về thương hiệu, nơi sản xuất, chất liệu và kích cỡ có thể do đối tác cung cấp. Người đọc nên đối chiếu thông tin và chính sách của nơi bán trước khi đặt.',
        'Fitsy ghi rõ liên kết tiếp thị. Người làm nội dung cần công bố mối quan hệ thương mại và nêu nguồn của các tuyên bố về sản phẩm.',
      ] },
    },
  },
  en: {
    title: 'Fitsy policies', intro: 'Learn how Fitsy handles data, supports accounts, and introduces products.',
    home: 'Fitsy home', partners: 'For partners', readMore: 'Read policies',
    topics: {
      data: { title: 'Privacy and data', points: [
        'Wardrobe items and saved outfits belong to your account. Manage profile visibility and outfit sharing in Settings.',
        'When you request recognition or a try-on, the relevant photos may be processed by AI services used by Fitsy. The preview helps you picture the outfit. Check measurements and the seller’s size guide before buying.',
      ] },
      shopping: { title: 'Shopping and Fitsy plans', points: [
        'Product prices on Fitsy are estimates. The seller shows the final price, shipping cost, delivery time, and return terms. Fitsy may earn a commission from affiliate links.',
        'Review prices, plan duration, and benefits in Subscription plans. Fitsy updates direct transfer orders once the payment has been reconciled.',
      ] },
      account: { title: 'Account and support', points: [
        'Use Settings to update your profile, manage visibility, or confirm account deletion. Required transaction records are handled according to retention obligations.',
        'In Customer support, choose a topic and copy your request. Include an order reference for payment questions and keep passwords and verification codes private.',
      ] },
      partners: { title: 'Partners and sponsored content', points: [
        'Partners may provide brand, origin, material, and sizing information. Check the seller’s information and policies before placing an order.',
        'Fitsy identifies affiliate links. Creators should disclose commercial relationships and provide sources for product claims.',
      ] },
    },
  },
  'zh-Hant': {
    title: 'Fitsy 政策', intro: '了解 Fitsy 如何處理資料、提供帳戶支援和介紹商品。',
    home: 'Fitsy 首頁', partners: '合作夥伴', readMore: '閱讀政策',
    topics: {
      data: { title: '隱私與資料', points: [
        '衣櫃與已儲存的穿搭會與帳戶連結。你可以在設定中管理個人檔案的瀏覽權限及穿搭分享方式。',
        '你要求辨識或試穿時，相關照片可能由 Fitsy 使用的人工智慧服務處理。試穿預覽可協助想像穿搭效果。購買前請核對尺寸和賣家的尺寸表。',
      ] },
      shopping: { title: '購物與 Fitsy 方案', points: [
        'Fitsy 上的商品價格僅供參考。最終價格、運費、送達時間及退換貨條件由賣家顯示。Fitsy 可能從聯盟連結獲得佣金。',
        '你可以在訂閱方案中查看價格、有效期限及權益。銀行轉帳完成對帳後，Fitsy 會更新訂單狀態。',
      ] },
      account: { title: '帳戶與支援', points: [
        '你可以在設定中更新個人檔案、調整瀏覽權限或確認刪除帳戶。依法須保留的交易紀錄會依保存要求處理。',
        '請在客服支援中選擇主題並複製訊息。付款問題可附上訂單代碼。請妥善保管密碼及驗證碼。',
      ] },
      partners: { title: '合作夥伴與贊助內容', points: [
        '品牌、產地、材質及尺寸資訊可能由合作夥伴提供。下單前請核對賣家資訊及政策。',
        'Fitsy 會標示聯盟連結。創作者應揭露商業關係並說明商品資訊的來源。',
      ] },
    },
  },
} satisfies Record<WardrobeLanguage, PolicyCopy>

export const policyPath = '/chinh-sach'
export const partnerPath = '/doi-tac'
