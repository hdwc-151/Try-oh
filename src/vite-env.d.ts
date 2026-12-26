/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_FEATURE_KOC?: string
  /** Liên kết ở Cài đặt → Giới thiệu; để trống thì ẩn dòng tương ứng. */
  readonly VITE_PRIVACY_URL?: string
  readonly VITE_TERMS_URL?: string
  readonly VITE_SUPPORT_EMAIL?: string
}

declare const __APP_VERSION__: string
declare const __BUILD_TIME__: string
