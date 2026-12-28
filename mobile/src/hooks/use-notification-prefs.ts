import { useQuery, useQueryClient } from '@tanstack/react-query';

import { authStorage } from '@/services/auth-storage';
import type { SocialNotification } from '@/types/api';
import { t } from '@/i18n';

/** Nhóm thông báo trong app mà người dùng bật/tắt được. */
export type NotificationGroup = 'requests' | 'polls' | 'results' | 'reviews';
export type NotificationPrefs = Record<NotificationGroup, boolean>;

export const NOTIFICATION_GROUPS: { key: NotificationGroup; title: string; detail: string }[] = [
  { key: 'requests', title: t('Lời mời kết bạn'), detail: t('Khi có người gửi lời mời kết bạn.') },
  { key: 'polls', title: t('Xin ý kiến'), detail: t('Khi bạn bè nhờ bạn bình chọn outfit.') },
  { key: 'results', title: t('Kết quả bình chọn'), detail: t('Khi bình chọn của bạn có kết quả.') },
  { key: 'reviews', title: t('Duyệt bài và sản phẩm'), detail: t('Kết quả duyệt bài KOC, sản phẩm và báo cáo.') },
];

const DEFAULT_PREFS: NotificationPrefs = { requests: true, polls: true, results: true, reviews: true };
const STORAGE_KEY = 'fitsy.notification-prefs';
const QUERY_KEY = ['notification-prefs'] as const;

function groupOf(notification: SocialNotification): NotificationGroup {
  switch (notification.kind) {
    case 'request': return 'requests';
    case 'poll': return 'polls';
    case 'result': return 'results';
    case undefined: return 'requests';
    default: return 'reviews';
  }
}

async function readPrefs(): Promise<NotificationPrefs> {
  const raw = await authStorage.getItem(STORAGE_KEY).catch(() => null);
  if (!raw) return DEFAULT_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<NotificationPrefs>;
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** Tùy chọn thông báo trong app, lưu trên máy này. */
export function useNotificationPrefs() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: QUERY_KEY, queryFn: readPrefs, staleTime: Infinity });
  const prefs = query.data ?? DEFAULT_PREFS;
  const setPref = (group: NotificationGroup, enabled: boolean) => {
    const next = { ...prefs, [group]: enabled };
    queryClient.setQueryData(QUERY_KEY, next);
    void authStorage.setItem(STORAGE_KEY, JSON.stringify(next)).catch(() => undefined);
  };
  return { prefs, setPref };
}

/** Xoá tùy chọn thông báo đã lưu trên máy (khi đăng xuất), để tài khoản sau dùng mặc định. */
export async function clearNotificationPrefs() {
  await authStorage.removeItem(STORAGE_KEY).catch(() => undefined);
}

/** Bỏ các thông báo thuộc nhóm người dùng đã tắt. */
export function filterNotifications(notifications: SocialNotification[], prefs: NotificationPrefs) {
  return notifications.filter((item) => prefs[groupOf(item)]);
}
