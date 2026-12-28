import { readStoredValue, storageKeys, writeStoredValue } from '../services/local-storage-keys'

/** Chế độ tối lúc mở trang: theo lựa chọn đã lưu, chưa chọn thì theo hệ điều hành. */
export function initialDarkMode(): boolean {
  const stored = readStoredValue(storageKeys.theme)
  if (stored === 'dark') return true
  if (stored === 'light') return false
  try {
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
  } catch {
    return false
  }
}

export function applyDarkMode(dark: boolean) {
  document.documentElement.classList.toggle('dark', dark)
}

/** Người dùng tự bật/tắt: ghi nhớ lựa chọn cho mọi trang (landing, đăng nhập, app). */
export function saveDarkMode(dark: boolean) {
  writeStoredValue(storageKeys.theme, dark ? 'dark' : 'light')
  applyDarkMode(dark)
}
