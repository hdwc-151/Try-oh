import * as Sentry from '@sentry/react-native';
import type { Breadcrumb } from '@sentry/react-native';
import type { ComponentType } from 'react';
import { Platform } from 'react-native';

/**
 * Theo dõi lỗi và crash bằng Sentry.
 *
 * Chỉ bật khi bản build có EXPO_PUBLIC_SENTRY_DSN. Không có DSN thì không gọi
 * Sentry.init, không bọc root component: app chạy y như chưa cài Sentry.
 *
 * Không gửi thông tin cá nhân:
 * - tắt sendDefaultPii (không suy IP, không gắn tham số route) và không gọi setUser;
 * - bỏ query/fragment khỏi URL trong breadcrumb và span (URL có thể chứa mã mời kết bạn,
 *   chữ ký ảnh R2 hoặc toạ độ thời tiết). Lọc cả lúc ghi breadcrumb lẫn lúc gửi sự kiện,
 *   vì breadcrumb của SDK gốc được gộp vào sự kiện JS mà không đi qua beforeBreadcrumb;
 * - tắt breadcrumb mạng của SDK gốc iOS: nó ghi nguyên query của mọi request NSURLSession
 *   (kể cả expo-image tải ảnh theo URL ký sẵn), mà crash gốc thì không qua bộ lọc JS;
 * - breadcrumb chạm chỉ giữ tên component, bỏ nhãn lấy từ accessibilityLabel/testID hoặc
 *   chữ hiển thị của phần tử (có thể là tên, @username của bạn bè);
 * - header sentry-trace/baggage chỉ gắn cho request tới backend Fitsy, không gửi sang bên
 *   thứ ba (Supabase, Open-Meteo...).
 *
 * Còn hở: crash gốc được dựng từ scope gốc, không qua beforeSend. Breadcrumb JS trong đó
 * đã lọc từ lúc ghi, breadcrumb mạng gốc đã tắt, nhưng breadcrumb gốc khác (vòng đời app,
 * thao tác trên control gốc của iOS) vẫn đi nguyên như SDK ghi.
 *
 * Source map chưa được tải lên khi build (chưa thêm config plugin của Sentry), nên
 * stack trace trên Sentry còn ở dạng đã rút gọn cho tới khi cấu hình tài khoản Sentry.
 */
const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN?.trim() || undefined;

/** Web dùng Fitsy Web riêng; bản web của app (render phía máy chủ) không gửi lên Sentry. */
export const observabilityEnabled = Boolean(dsn) && Platform.OS !== 'web';

/** Giữ lại 10% phiên điều hướng/request để đo hiệu năng, đủ thấp để không tốn hạn mức. */
const TRACES_SAMPLE_RATE = 0.1;
const URL_KEYS = ['url', 'http.url', 'url.full'] as const;
/** 'touch' do TouchEventBoundary ghi, 'ui.multiClick' do bộ phát hiện chạm liên tục ghi. */
const TOUCH_CATEGORIES: ReadonlySet<string> = new Set(['touch', 'ui.multiClick']);
const TOUCH_COMPONENT_KEYS = ['name', 'element', 'file'] as const;

const withoutQuery = (url: string) => url.split(/[?#]/, 1)[0] ?? url;
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const apiUrl = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '');
/** Khớp đúng gốc URL backend; không khớp host khác chung tiền tố (vd. api.x.com.evil.com). */
const TRACE_PROPAGATION_TARGETS = apiUrl ? [new RegExp(`^${escapeRegExp(apiUrl)}(?:[/?#]|$)`)] : [];

function scrubUrls(data: Record<string, unknown> | undefined) {
  if (!data) return;
  for (const key of URL_KEYS) {
    const value = data[key];
    if (typeof value === 'string') data[key] = withoutQuery(value);
  }
  delete data['http.query'];
  delete data['http.fragment'];
}

/** Chỉ giữ tên component trên đường chạm; bỏ nhãn, chữ hiển thị và mọi trường khác. */
function scrubTouch(breadcrumb: Breadcrumb) {
  const { path, clickCount } = breadcrumb.data ?? {};
  const components = (Array.isArray(path) ? path : []).flatMap((item: unknown) => {
    if (!item || typeof item !== 'object') return [];
    const info: Record<string, string> = {};
    for (const key of TOUCH_COMPONENT_KEYS) {
      const value = (item as Record<string, unknown>)[key];
      if (typeof value === 'string') info[key] = value;
    }
    return info.name ? [info] : [];
  });
  const data: Record<string, unknown> = { path: components };
  if (typeof clickCount === 'number') data.clickCount = clickCount;
  breadcrumb.data = components.length ? data : undefined;
  breadcrumb.message = components[0] ? `Touch event within element: ${components[0].name}` : undefined;
}

/** Lọc tại chỗ; gọi lại nhiều lần trên cùng breadcrumb vẫn cho cùng kết quả. */
function scrubBreadcrumb(breadcrumb: Breadcrumb) {
  if (breadcrumb.category && TOUCH_CATEGORIES.has(breadcrumb.category)) scrubTouch(breadcrumb);
  else scrubUrls(breadcrumb.data);
  return breadcrumb;
}

/** Gắn bản cập nhật OTA đang chạy để biết lỗi đến từ bản build hay bản `eas update` nào. */
function tagRunningUpdate() {
  try {
    // Nạp muộn: dev build cũ chưa có module gốc ExpoUpdates thì bỏ qua, không làm app văng.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Updates = require('expo-updates') as typeof import('expo-updates');
    const scope = Sentry.getGlobalScope();
    scope.setTag('expo-is-embedded-update', Updates.isEmbeddedLaunch);
    if (Updates.updateId) scope.setTag('expo-update-id', Updates.updateId);
    if (Updates.channel) scope.setTag('expo-channel', Updates.channel);
    if (Updates.runtimeVersion) scope.setTag('expo-runtime-version', Updates.runtimeVersion);
  } catch {
    // Không có expo-updates trong bản cài đặt này.
  }
}

let initialized = false;

/** Gọi một lần ở cấp module của root layout, trước khi render. */
export function initObservability() {
  if (!observabilityEnabled || initialized) return;
  initialized = true;
  Sentry.init({
    dsn,
    environment: __DEV__ ? 'development' : 'production',
    enableNative: true,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    // JS đã ghi breadcrumb cho fetch/XHR (qua bộ lọc bên dưới); bản gốc iOS chỉ trùng lặp và lộ query.
    enableNetworkBreadcrumbs: false,
    tracesSampleRate: TRACES_SAMPLE_RATE,
    tracePropagationTargets: TRACE_PROPAGATION_TARGETS,
    integrations: [Sentry.expoRouterIntegration()],
    beforeBreadcrumb: scrubBreadcrumb,
    // Chạy sau processEvent của các integration, nên bắt được breadcrumb gốc vừa gộp vào sự kiện.
    beforeSend: (event) => {
      event.breadcrumbs?.forEach(scrubBreadcrumb);
      return event;
    },
    beforeSendTransaction: (event) => {
      event.breadcrumbs?.forEach(scrubBreadcrumb);
      return event;
    },
    beforeSendSpan: (span) => {
      scrubUrls(span.data);
      return span;
    },
  });
  tagRunningUpdate();
}

/** Bọc root component bằng Sentry.wrap khi đã bật; không có DSN thì trả nguyên component. */
export function withObservability<P extends Record<string, unknown>>(Root: ComponentType<P>): ComponentType<P> {
  // Không đọc chữ con của phần tử được chạm; nhãn accessibilityLabel vẫn bị đọc nên lọc thêm ở scrubTouch.
  return observabilityEnabled
    ? Sentry.wrap(Root, { touchEventBoundaryProps: { extractTextFromChildren: false } })
    : Root;
}
