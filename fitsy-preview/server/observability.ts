import type { Breadcrumb, ErrorEvent, NodeOptions } from '@sentry/node'

/**
 * Báo lỗi máy chủ lên Sentry. Chỉ bật khi có SENTRY_DSN: không có DSN thì SDK không
 * được tải và mọi hàm dưới đây không làm gì, nên chạy local, test và CI không cần cấu hình.
 *
 * Module này phải được import ngay sau `dotenv/config` trong server/index.ts để Sentry
 * gắn vào node:http trước khi máy chủ được tạo (mỗi request có scope riêng).
 */
type SentryModule = typeof import('@sentry/node')

export type ErrorReportContext = {
  /** Mã request trả cho client, để đối chiếu sự kiện Sentry với log trên Render. */
  requestId?: string
  /** Nơi bắt được lỗi, ví dụ "http", "unhandledRejection". */
  source?: string
  [key: string]: string | number | boolean | undefined
}

// Chỉ giữ vài header vô hại; cookie, authorization và mọi header khác bị bỏ trước khi gửi.
const ALLOWED_REQUEST_HEADERS = new Set(['accept', 'content-length', 'content-type', 'user-agent', 'x-request-id'])

// Query và #hash có thể chứa token (đặt lại mật khẩu, OAuth code, chữ ký URL R2): chỉ gửi phần path.
const withoutQuery = (url: string): string => url.split(/[?#]/, 1)[0] ?? ''

export const scrubEvent = (event: ErrorEvent): ErrorEvent => {
  const request = event.request
  if (request) {
    delete request.cookies
    delete request.data
    delete request.query_string
    delete request.env
    if (request.url) request.url = withoutQuery(request.url)
    if (request.headers) {
      request.headers = Object.fromEntries(
        Object.entries(request.headers).filter(([name]) => ALLOWED_REQUEST_HEADERS.has(name.toLowerCase())),
      )
    }
  }
  return event
}

export const scrubBreadcrumb = (breadcrumb: Breadcrumb): Breadcrumb => {
  if (!breadcrumb.data) return breadcrumb
  const data = { ...breadcrumb.data }
  delete data['http.query']
  delete data['http.fragment']
  if (typeof data.url === 'string') data.url = withoutQuery(data.url)
  return { ...breadcrumb, data }
}

// Console: log máy chủ có thể chứa email/nội dung người dùng. LocalVariables: chụp giá trị biến
// (mật khẩu, token). Hai handler process tự viết trong index.ts báo lỗi thay cho bản mặc định,
// tránh gửi trùng và tránh Sentry tự thoát process.
const EXCLUDED_INTEGRATIONS = new Set(['Console', 'OnUncaughtException', 'OnUnhandledRejection'])

const buildOptions = (dsn: string): NodeOptions => ({
  dsn,
  environment: process.env.SENTRY_ENVIRONMENT?.trim() || process.env.NODE_ENV || 'development',
  // Render đặt RENDER_GIT_COMMIT cho mỗi bản deploy, nhờ đó biết lỗi thuộc commit nào.
  release: process.env.RENDER_GIT_COMMIT?.trim() || undefined,
  // Chỉ bắt lỗi, không thu trace hiệu năng: không đặt tracesSampleRate nên tracing tắt hẳn
  // (đặt 0 vẫn nạp thêm vài chục integration tracing vô ích trên instance 512 MB). Muốn bật thử
  // thì đặt SENTRY_TRACES_SAMPLE_RATE nhỏ, ví dụ 0.05. Không gắn header sentry-trace/baggage
  // vào request đi ra (OpenRouter, R2, Supabase, cổng thanh toán).
  tracePropagationTargets: [],
  // Tương đương sendDefaultPii: false ở SDK v11: không gửi thông tin người dùng, cookie,
  // header, body, query hay giá trị biến cục bộ.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: [...ALLOWED_REQUEST_HEADERS] }, response: false },
    httpBodies: [],
    urlQueryParams: false,
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    genAI: { inputs: false, outputs: false },
  },
  integrations: (defaults) => defaults.filter(integration =>
    !EXCLUDED_INTEGRATIONS.has(integration.name) && !integration.name.startsWith('LocalVariables')),
  beforeSend: scrubEvent,
  beforeBreadcrumb: scrubBreadcrumb,
})

const dsn = process.env.SENTRY_DSN?.trim()
let sentry: SentryModule | undefined

if (dsn) {
  try {
    const sdk = await import('@sentry/node')
    const options = buildOptions(dsn)
    sdk.init(options)
    sentry = sdk
    console.info(`[sentry] Đã bật báo lỗi máy chủ (môi trường "${options.environment}").`)
  } catch (error) {
    // Lỗi giám sát không được làm máy chủ không khởi động được.
    console.warn('[sentry] Không khởi tạo được Sentry:', error instanceof Error ? error.message : error)
  }
}

/** Gửi một lỗi không lường trước lên Sentry. Không có SENTRY_DSN thì không làm gì. */
export const reportError = (error: unknown, context: ErrorReportContext = {}): void => {
  if (!sentry) return
  const { requestId, source, ...extra } = context
  const tags: Record<string, string> = {}
  if (requestId) tags.requestId = requestId
  if (source) tags.source = source
  try {
    sentry.captureException(error, { tags, extra })
  } catch {
    // Báo lỗi thất bại thì thôi; log console của nơi gọi vẫn còn.
  }
}

/** Chờ gửi nốt các sự kiện đang xếp hàng trước khi process thoát. */
export const flushErrorReports = async (timeoutMs = 2_000): Promise<void> => {
  if (!sentry) return
  await sentry.flush(timeoutMs).catch(() => false)
}
