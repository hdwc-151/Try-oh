import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { appLanguage, prepareAppLanguage } from './i18n'
import { loadFeatureFlags } from './lib/features'
import { authApi } from './services/auth-api'
import { appReturnLink } from './features/plans/app-return'
import { applyDarkMode, initialDarkMode } from './lib/theme'
import { AppErrorBoundary } from './shared/components/AppErrorBoundary'
import './styles/index.css'

// T12: áp chế độ tối ngay từ đầu để trang đăng nhập / đăng ký cũng theo lựa chọn đã lưu hoặc hệ điều hành.
applyDarkMode(initialDarkMode())

document.documentElement.lang = appLanguage()

type SentryBrowser = typeof import('@sentry/react')

// Báo lỗi trình duyệt lên Sentry chỉ khi bản build có VITE_SENTRY_DSN. SDK nằm ở chunk riêng và
// chỉ được tải khi bật, nên bản không cấu hình không tải thêm byte nào lúc mở trang.
const sentryDsn = (import.meta.env.VITE_SENTRY_DSN as string | undefined)?.trim()
let sentry: SentryBrowser | undefined
// Lỗi render xảy ra trước khi SDK tải xong được giữ lại (vài lỗi đầu) rồi gửi sau.
const pendingRenderErrors: Array<{ error: Error; componentStack?: string }> = []

const captureRenderError = (sdk: SentryBrowser, error: Error, componentStack?: string) => {
  sdk.captureException(error, {
    tags: { source: 'render' },
    contexts: { react: { componentStack: componentStack ?? '' } },
  })
}

const reportRenderError = (error: Error, componentStack?: string) => {
  if (!sentryDsn) return
  if (sentry) captureRenderError(sentry, error, componentStack)
  else if (pendingRenderErrors.length < 5) pendingRenderErrors.push({ error, componentStack })
}

// Query và #hash có thể chứa token (khôi phục mật khẩu, đăng nhập Google): chỉ gửi phần path.
const withoutQuery = (url: string) => url.split(/[?#]/, 1)[0] ?? ''

if (sentryDsn) {
  import('@sentry/react')
    .then((sdk) => {
      sdk.init({
        dsn: sentryDsn,
        environment: import.meta.env.MODE,
        // Chỉ bắt lỗi: không tracing, không session replay, không gắn header trace vào request.
        tracePropagationTargets: [],
        // Tương đương sendDefaultPii: false ở SDK v11.
        dataCollection: {
          userInfo: false,
          cookies: false,
          httpHeaders: false,
          httpBodies: [],
          urlQueryParams: false,
          stackFrameVariables: false,
        },
        ignoreErrors: [
          'ResizeObserver loop limit exceeded',
          'ResizeObserver loop completed with undelivered notifications',
        ],
        // Lỗi do tiện ích trình duyệt của người dùng, không phải của ứng dụng.
        denyUrls: [/^(chrome|moz|safari-web)-extension:\/\//],
        beforeSend(event) {
          const request = event.request
          if (request) {
            const userAgent = request.headers?.['User-Agent']
            event.request = {
              ...(request.url ? { url: withoutQuery(request.url) } : {}),
              ...(userAgent ? { headers: { 'User-Agent': userAgent } } : {}),
            }
          }
          return event
        },
        beforeBreadcrumb(breadcrumb) {
          // Log console có thể chứa dữ liệu người dùng.
          if (breadcrumb.category === 'console') return null
          if (!breadcrumb.data) return breadcrumb
          const data = { ...breadcrumb.data }
          for (const key of ['url', 'from', 'to']) {
            const value: unknown = data[key]
            if (typeof value === 'string') data[key] = withoutQuery(value)
          }
          return { ...breadcrumb, data }
        },
      })
      sentry = sdk
      for (const { error, componentStack } of pendingRenderErrors.splice(0)) {
        captureRenderError(sdk, error, componentStack)
      }
    })
    .catch(() => {
      // Không tải được SDK (mạng, trình chặn quảng cáo): ứng dụng vẫn chạy bình thường.
    })
}

// After a deploy, a tab that was already open still points at the previous
// build's code-split files, which no longer exist. Reload once to pick up the
// new build instead of failing when the user opens another screen.
window.addEventListener('vite:preloadError', (event) => {
  // Offline: reloading would replace a usable page with the browser's error page.
  if (!navigator.onLine) return
  const RELOAD_FLAG = 'fitsy.chunk-reload'
  try {
    // At most one automatic reload a minute, so a genuinely missing file cannot loop.
    const lastReload = Number(window.sessionStorage.getItem(RELOAD_FLAG) ?? 0)
    if (Date.now() - lastReload < 60_000) return
    window.sessionStorage.setItem(RELOAD_FLAG, String(Date.now()))
  } catch {
    return
  }
  event.preventDefault()
  window.location.reload()
})

// Cờ tính năng (admin bật/tắt) cần có trước khi vẽ menu và trang; tối đa ~2,5 giây, lỗi thì dùng mặc định.
// P7: App được nạp sau khi có từ điển tiếng Anh (chỉ khi người dùng chọn tiếng Anh), để các câu khai báo
// ở cấp module trong App và các màn của nó được dịch đúng. Người dùng tiếng Việt không phải tải từ điển.
// Kiểm tra phiên đăng nhập song song, không chờ App và /api/config xong rồi mới bắt đầu.
// Quay về từ trang thanh toán mở từ app mobile: chỉ cần mở lại app, không cần đăng nhập web hay tải App.
const mobileReturn = appReturnLink(window.location.pathname, window.location.search)
if (mobileReturn) {
  void prepareAppLanguage().catch(() => undefined).then(() => import('./features/plans/AppReturnPage')).then(({ AppReturnPage }) => {
    createRoot(document.getElementById('root')!).render(<StrictMode><AppReturnPage link={mobileReturn}/></StrictMode>)
  })
} else {
  startApp()
}

function startApp() {
  authApi.prefetchMe()
  const appModule = prepareAppLanguage().catch(() => undefined).then(() => import('./App'))
  void Promise.all([appModule, loadFeatureFlags().catch(() => undefined)]).then(([{ default: App }]) => {
    createRoot(document.getElementById('root')!).render(
      <StrictMode>
        <AppErrorBoundary onError={reportRenderError}>
          <App />
        </AppErrorBoundary>
      </StrictMode>,
    )
  })
}
