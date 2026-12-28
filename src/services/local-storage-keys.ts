const PREFIX = 'fitsy:'

export const storageKeys = {
  theme: `${PREFIX}theme`,
  lastRecommendations: (userId: string) => `${PREFIX}last-recommendations:${userId}:v2`,
  wardrobePageSize: `${PREFIX}wardrobe-page-size`,
  onboarding: (userId: string) => `${PREFIX}onboarding:${userId}:v1`,
  stylePreferences: (userId: string) => `${PREFIX}style-preferences:${userId}:v1`,
  notificationPrefs: `${PREFIX}notification-prefs:v1`,
  fittingSelection: (userId: string) => `${PREFIX}fitting-selection:${userId}:v1`,
  pendingGeneration: (userId: string) => `${PREFIX}pending-generation:${userId}:v1`,
  guide: (userId: string) => `${PREFIX}guide:${userId}:v1`,
}

export function readStoredValue(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function removeStoredValue(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Như writeStoredValue: trình duyệt chặn bộ nhớ thì không có gì để xoá.
  }
}

export function writeStoredValue(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Trình duyệt chặn bộ nhớ (chế độ riêng tư…): bỏ qua, chỉ mất ghi nhớ cục bộ.
  }
}
