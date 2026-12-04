import { beforeEach, describe, expect, it } from 'vitest'
import { readStoredValue, storageKeys, writeStoredValue } from './local-storage-keys'

describe('local storage keys', () => {
  beforeEach(() => window.localStorage.clear())

  it('đọc tùy chọn giao diện đã lưu của Fitsy', () => {
    window.localStorage.setItem('fitsy:theme', 'dark')
    expect(readStoredValue(storageKeys.theme)).toBe('dark')
    expect(window.localStorage.getItem('fitsy:theme')).toBe('dark')
  })

  it('đọc trạng thái hướng dẫn theo đúng tài khoản', () => {
    writeStoredValue(storageKeys.onboarding('u2'), 'complete')
    writeStoredValue(storageKeys.onboarding('u1'), 'pending')
    expect(readStoredValue(storageKeys.onboarding('u1'))).toBe('pending')
    expect(readStoredValue(storageKeys.onboarding('u2'))).toBe('complete')
  })

  it('trả về null khi chưa có gì', () => {
    expect(readStoredValue(storageKeys.theme)).toBeNull()
  })
})
