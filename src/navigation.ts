import { featureEnabled } from './lib/features'
import type { FeatureKey } from '../server/features/types'
import { t } from './i18n'

export type AppView = 'wardrobe' | 'fitting' | 'outfits' | 'profile' | 'settings' | 'plans' | 'feed' | 'friends' | 'koc' | 'shop' | 'admin' | 'user-profile'

/** Tên trang hiện ở tiêu đề tab trình duyệt, theo ngôn ngữ đang dùng. */
export const appViewTitle = (view: AppView): string => ({
  wardrobe: t('Tủ đồ'),
  fitting: t('Phòng thử'),
  outfits: t('Bộ sưu tập'),
  profile: t('Hồ sơ'),
  settings: t('Cài đặt'),
  plans: t('Gói đăng ký'),
  feed: t('Bảng tin'),
  friends: t('Bạn bè'),
  koc: 'KOL/KOC',
  shop: t('Cửa hàng'),
  admin: t('Quản trị'),
  'user-profile': t('Hồ sơ'),
} satisfies Record<AppView, string>)[view]

export const appViewPaths: Record<AppView, string> = {
  wardrobe: '/tu-do',
  fitting: '/phong-thu',
  outfits: '/bo-do-cua-toi',
  profile: '/tai-khoan',
  settings: '/cai-dat',
  plans: '/goi-dang-ky',
  feed: '/bang-tin',
  friends: '/ban-be',
  koc: '/koc',
  shop: '/cua-hang',
  admin: '/admin',
  'user-profile': '/ho-so',
}

export const resolveAppView = (pathname: string): AppView | null => {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  const view = (Object.entries(appViewPaths).find(([, path]) => path === normalized)?.[0] as AppView | undefined) ?? null
  // Trang của tính năng đang tắt coi như đường dẫn lạ (App mở trang mặc định).
  return view && viewAvailable(view) ? view : null
}

/** Trang thuộc tính năng nào (cờ tắt thì ẩn khỏi menu và không mở được). */
const viewFeature: Partial<Record<AppView, FeatureKey>> = { koc: 'koc', shop: 'shop', feed: 'social', friends: 'social' }

export const viewAvailable = (view: AppView): boolean => {
  const key = viewFeature[view]
  return !key || featureEnabled(key)
}

/** Trang mở khi đường dẫn lạ: bảng tin, hoặc tủ đồ khi mạng xã hội đang tắt. */
export const defaultAppView = (): AppView => (featureEnabled('social') ? 'feed' : 'wardrobe')
