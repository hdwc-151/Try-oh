export type AppView = 'wardrobe' | 'fitting' | 'outfits' | 'profile' | 'settings' | 'plans' | 'feed' | 'friends' | 'koc' | 'shop' | 'admin' | 'user-profile'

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
  return (Object.entries(appViewPaths).find(([, path]) => path === normalized)?.[0] as AppView | undefined) ?? null
}
