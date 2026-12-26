import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import { loadEnglish } from '../i18n'

// Web tải từ điển tiếng Anh khi cần (P7); trong test nạp sẵn để mọi câu tiếng Anh dịch đồng bộ như trước.
await loadEnglish()

afterEach(() => {
  cleanup()
})

// jsdom không có matchMedia; trang landing dùng nó để biết khách có bật giảm chuyển động không.
if (typeof window !== 'undefined' && typeof window.matchMedia !== 'function') {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    }),
  })
}

