import { renderHook } from '@testing-library/react'
import { beforeEach, expect, it, vi } from 'vitest'
import { useGuideStore } from './guide-store'
import { useAutoOpenGuide } from './use-auto-open-guide'

beforeEach(() => {
  window.localStorage.clear()
  useGuideStore.getState().load('u1')
})

const run = (initialProps: { pending: boolean; ready: boolean; items: number }) => {
  const decided = vi.fn()
  return { decided, ...renderHook(({ pending, ready, items }) => useAutoOpenGuide(pending, ready, items, decided), { initialProps }) }
}

it('tài khoản mới: chờ dữ liệu tải xong rồi mới bật', () => {
  const { decided, rerender } = run({ pending: true, ready: false, items: 0 })
  expect(useGuideStore.getState().status).toBe('none')
  rerender({ pending: true, ready: true, items: 0 })
  expect(useGuideStore.getState().status).toBe('open')
  expect(decided).toHaveBeenCalledTimes(1)
})

it('tài khoản cũ gặp lại phần thiết lập: không tự bật', () => {
  const { decided } = run({ pending: true, ready: true, items: 3 })
  expect(decided).toHaveBeenCalledTimes(1)
  expect(useGuideStore.getState().status).toBe('none')
})

it('không qua phần thiết lập lần đầu thì không bật', () => {
  run({ pending: false, ready: true, items: 0 })
  expect(useGuideStore.getState().status).toBe('none')
})
