import type { WardrobeLanguage } from '../wardrobe/ui-language'

export const settingsGroups = [
  { id: 'account', items: ['profile', 'security'] },
  { id: 'privacy', items: ['visibility', 'blocked'] },
  { id: 'experience', items: ['appearance', 'language'] },
  { id: 'billing', items: ['plans'] },
  { id: 'help', items: ['policies', 'support'] },
] as const

export type SettingsGroup = typeof settingsGroups[number]['id']
export type SettingId = typeof settingsGroups[number]['items'][number]

type DirectoryCopy = {
  title: string; description: string; search: string; noResults: string; back: string
  groups: Record<SettingsGroup, string>
  items: Record<SettingId, string>
}

export const settingsCopy = {
  vi: {
    title: 'Cài đặt', description: 'Quản lý hồ sơ, quyền riêng tư và cách bạn dùng Fitsy.',
    search: 'Tìm trong cài đặt', noResults: 'Không tìm thấy mục phù hợp.', back: 'Tất cả cài đặt',
    groups: { account: 'Tài khoản', privacy: 'Quyền riêng tư', experience: 'Trải nghiệm', billing: 'Gói và thanh toán', help: 'Hỗ trợ và chính sách' },
    items: { profile: 'Hồ sơ', security: 'Đăng nhập và bảo mật', visibility: 'Chia sẻ và hiển thị', blocked: 'Tài khoản đã chặn',
      appearance: 'Giao diện', language: 'Ngôn ngữ', plans: 'Gói đăng ký', policies: 'Chính sách Fitsy', support: 'Chăm sóc khách hàng' },
  },
  en: {
    title: 'Settings', description: 'Manage your profile, privacy, and Fitsy experience.',
    search: 'Search settings', noResults: 'No matching settings.', back: 'All settings',
    groups: { account: 'Account', privacy: 'Privacy', experience: 'Experience', billing: 'Plans and payments', help: 'Support and policies' },
    items: { profile: 'Profile', security: 'Sign-in and security', visibility: 'Sharing and visibility', blocked: 'Blocked accounts',
      appearance: 'Appearance', language: 'Language', plans: 'Subscription plans', policies: 'Fitsy policies', support: 'Customer support' },
  },
  'zh-Hant': {
    title: '設定', description: '管理個人檔案、隱私及 Fitsy 使用體驗。',
    search: '搜尋設定', noResults: '找不到符合的設定。', back: '所有設定',
    groups: { account: '帳戶', privacy: '隱私', experience: '使用體驗', billing: '方案與付款', help: '支援與政策' },
    items: { profile: '個人檔案', security: '登入與安全', visibility: '分享與瀏覽權限', blocked: '已封鎖帳戶',
      appearance: '外觀', language: '語言', plans: '訂閱方案', policies: 'Fitsy 政策', support: '客服支援' },
  },
} satisfies Record<WardrobeLanguage, DirectoryCopy>

const keywords: Partial<Record<SettingId, string>> = {
  security: 'mật khẩu email đăng xuất xóa tài khoản password delete account email 刪除 密碼',
  visibility: 'ảnh tủ đồ lời mời dữ liệu photo wardrobe data invite 照片 資料 邀請',
  plans: 'giá lượt thanh toán chuyển khoản price credits payment transfer 價格 額度 轉帳',
  policies: 'đổi trả dữ liệu điều khoản returns data terms 退貨 資料 條款',
  support: 'liên hệ khiếu nại help contact complaint 聯絡 客訴',
}

const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim()

export function findSettings(language: WardrobeLanguage, query: string, hidden: readonly SettingId[] = []) {
  const copy = settingsCopy[language]
  const tokens = fold(query).split(/\s+/u).filter(Boolean)
  return settingsGroups.map(group => ({
    id: group.id,
    items: group.items.filter(item => {
      if (hidden.includes(item)) return false
      const searchable = fold([copy.groups[group.id], copy.items[item], keywords[item]].join(' '))
      return tokens.every(token => searchable.includes(token))
    }),
  })).filter(group => group.items.length > 0)
}
