/** Scheme của app mobile Fitsy (mobile/app.json "scheme"). Cố định ở đây, không lấy từ địa chỉ trang. */
export const MOBILE_APP_SCHEME = 'fitsy'

const ORDER_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Cổng thanh toán đưa người dùng app mobile về /goi-dang-ky?app=1&payment=…&order=… (máy chủ thêm app=1 khi app
 * tạo đơn). Trả về link mở lại màn Gói trong app, hoặc null nếu trang không phải lượt quay về của app.
 * Chỉ dựng link từ scheme cố định và mã đơn hợp lệ, không chuyển tới địa chỉ nào lấy từ query.
 */
export function appReturnLink(pathname: string, search: string): string | null {
  if (pathname.replace(/\/+$/, '') !== '/goi-dang-ky') return null
  const params = new URLSearchParams(search)
  if (params.get('app') !== '1') return null
  const payment = params.get('payment')
  const order = params.get('order') ?? ''
  if ((payment !== 'pending' && payment !== 'cancelled') || !ORDER_ID.test(order)) return null
  return `${MOBILE_APP_SCHEME}://plans?payment=${payment}&order=${encodeURIComponent(order)}`
}
