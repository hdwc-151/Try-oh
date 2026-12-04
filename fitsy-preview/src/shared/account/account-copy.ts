export const supportContacts: { email: string; phone: string } = { email: '', phone: '' }

export const supportTopics = ['account', 'photos', 'payments'] as const
export type SupportTopic = (typeof supportTopics)[number]

const vi = {
  support: 'Chăm sóc khách hàng', topic: 'Vấn đề cần hỗ trợ', email: 'Email', phone: 'Số điện thoại',
  draft: 'Mô tả vấn đề', copy: 'Sao chép yêu cầu', copied: 'Đã sao chép yêu cầu.', copyFailed: 'Chưa sao chép được. Bạn có thể chọn và sao chép nội dung.',
  topics: { account: 'Tài khoản', photos: 'Tủ đồ và ảnh', payments: 'Gói và thanh toán' },
  advice: {
    account: 'Mô tả vấn đề khi đăng nhập hoặc đồng bộ. Giữ kín mật khẩu và mã xác thực.',
    photos: 'Ghi thiết bị, bước gặp lỗi và thông báo hiển thị.',
    payments: 'Nếu đã chuyển khoản, ghi mã đơn hoặc nội dung chuyển khoản. Giữ kín thông tin ngân hàng cá nhân.',
  },
  delete: 'Xóa vĩnh viễn tài khoản',
  warning: 'Hồ sơ, tủ đồ, ảnh và bài đăng sẽ bị xóa. Bạn sẽ không thể khôi phục tài khoản. Dữ liệu giao dịch cần lưu sẽ được ẩn danh.',
  proceed: 'Tiếp tục xác nhận', phrase: 'XÓA', enter: 'Nhập XÓA để xác nhận', cancel: 'Hủy',
  confirm: 'Xóa vĩnh viễn', pending: 'Đang xóa tài khoản…', failed: 'Chưa xóa được tài khoản. Vui lòng thử lại.',
}

export const accountCopy = {
  vi,
  en: {
    support: 'Customer support', topic: 'Support topic', email: 'Email', phone: 'Phone',
    draft: 'Describe the issue', copy: 'Copy request', copied: 'Request copied.', copyFailed: 'Copy failed. You can select and copy the request.',
    topics: { account: 'Account', photos: 'Wardrobe and photos', payments: 'Plans and payments' },
    advice: {
      account: 'Describe any sign-in or sync issues. Keep passwords and verification codes private.',
      photos: 'Include your device, the step you reached, and the error message.',
      payments: 'If you transferred money, include your order or transfer reference. Keep personal banking details private.',
    },
    delete: 'Permanently delete account',
    warning: 'Your profile, wardrobe, photos, and posts will be deleted. You cannot recover the account. Required transaction records are anonymized.',
    proceed: 'Continue to confirmation', phrase: 'DELETE', enter: 'Enter DELETE to confirm', cancel: 'Cancel',
    confirm: 'Delete permanently', pending: 'Deleting account…', failed: 'Your account could not be deleted. Try again.',
  },
  'zh-Hant': {
    support: '客服支援', topic: '支援主題', email: '電子郵件', phone: '電話',
    draft: '描述問題', copy: '複製支援訊息', copied: '已複製支援訊息。', copyFailed: '無法自動複製，請選取並複製訊息。',
    topics: { account: '帳戶', photos: '衣櫃與照片', payments: '方案與付款' },
    advice: {
      account: '請描述登入或同步問題。請保護密碼及驗證碼。',
      photos: '請記下裝置、發生問題的步驟及畫面顯示的錯誤訊息。',
      payments: '若已轉帳，請提供訂單或轉帳備註的代碼。請保護個人銀行資料。',
    },
    delete: '永久刪除帳戶',
    warning: '個人檔案、衣櫃、照片及貼文將被刪除，帳戶無法復原。依法須保留的交易紀錄會匿名化。',
    proceed: '繼續確認', phrase: '刪除', enter: '輸入「刪除」以確認', cancel: '取消',
    confirm: '永久刪除', pending: '正在刪除帳戶…', failed: '無法刪除帳戶，請再試一次。',
  },
} satisfies Record<'vi' | 'en' | 'zh-Hant', typeof vi>

export const deletePhraseMatches = (value: string, phrase: string) => value.trim().normalize('NFC') === phrase
