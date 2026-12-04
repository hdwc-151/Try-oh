const PREFIX = 'fitsy:'

export const storageKeys = {
  theme: `${PREFIX}theme`,
  onboarding: (userId: string) => `${PREFIX}onboarding:${userId}:v1`,
  stylePreferences: (userId: string) => `${PREFIX}style-preferences:${userId}:v1`,
}

export function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeStoredValue(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Trình duyệt chặn bộ nhớ (chế độ riêng tư…): bỏ qua, chỉ mất ghi nhớ cục bộ.
  }
}
