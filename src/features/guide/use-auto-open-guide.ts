import { useEffect } from 'react'
import { useGuideStore } from './guide-store'

/**
 * Bật bảng việc khi phần thiết lập lần đầu vừa đóng. Tài khoản cũ có thể vẫn gặp phần thiết lập trên trình duyệt mới
 * (tạo trước khi máy chủ nhớ việc này, hoặc chỉ dùng app), nên chỉ bật khi tài khoản chưa có món và chưa có bộ nào.
 */
export function useAutoOpenGuide(pending: boolean, ready: boolean, itemCount: number, onDecided: () => void) {
  useEffect(() => {
    if (!pending || !ready) return
    onDecided()
    if (itemCount === 0) useGuideStore.getState().open()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- quyết định một lần khi dữ liệu vừa tải xong
  }, [pending, ready])
}
