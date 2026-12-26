/** Đường dẫn trang Chính sách quyền riêng tư và Điều khoản trong app (T10). */
export type LegalPageKind = 'privacy' | 'terms'

export const LEGAL_PATHS: Record<LegalPageKind, string> = {
  privacy: '/chinh-sach-quyen-rieng-tu',
  terms: '/dieu-khoan-su-dung',
}

export const resolveLegalPage = (pathname: string): LegalPageKind | null => {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return (Object.entries(LEGAL_PATHS).find(([, path]) => path === normalized)?.[0] as LegalPageKind | undefined) ?? null
}
