import { appLanguage } from '../i18n'

// P10: máy chủ gói thấp ngủ sau ~15 phút không có request; lượt gọi đầu sau đó mất 30–60 giây.
// Khi chưa có phản hồi nào trong khoảng đó mà một lượt đọc chờ quá vài giây, báo cho giao diện hiện
// một dòng "máy chủ đang khởi động" (ServerWakeNotice) thay vì để người dùng thấy trang đứng im.
export const SERVER_WAKE_EVENT = 'fitsy:server-wake'
const possiblyAsleepAfterMs = 14 * 60_000
const slowReadMs = 4_000
let lastResponseAt = Date.now()
let waiting = 0

const announce = (waking: boolean) => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent<boolean>(SERVER_WAKE_EVENT, { detail: waking }))
}

export const apiFetch = (input: RequestInfo | URL, init: RequestInit = {}) => {
  const method = (init.method ?? 'GET').toUpperCase()
  const headers = new Headers(init.headers)
  // Máy chủ trả tên món theo ngôn ngữ giao diện đang dùng.
  headers.set('X-App-Language', appLanguage())
  if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS') headers.set('X-Fitting-Room-Request', '1')
  const request = fetch(input, { ...init, headers })
  if (method !== 'GET' || Date.now() - lastResponseAt <= possiblyAsleepAfterMs) {
    void request.then(() => { lastResponseAt = Date.now() }, () => undefined)
    return request
  }
  let announced = false
  const timer = setTimeout(() => {
    announced = true
    waiting += 1
    if (waiting === 1) announce(true)
  }, slowReadMs)
  const settle = () => {
    clearTimeout(timer)
    if (!announced) return
    waiting -= 1
    if (waiting === 0) announce(false)
  }
  void request.then(() => { lastResponseAt = Date.now(); settle() }, settle)
  return request
}

const inflightReads = new Map<string, Promise<unknown>>()

/** Nhiều chỗ cùng đọc một dữ liệu khi lượt trước chưa xong (mở trang, StrictMode) thì dùng chung lượt đó. */
export const shareInflight = <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const pending = inflightReads.get(key) as Promise<T> | undefined
  if (pending) return pending
  const request = load()
  inflightReads.set(key, request)
  const clear = () => { if (inflightReads.get(key) === request) inflightReads.delete(key) }
  void request.then(clear, clear)
  return request
}
