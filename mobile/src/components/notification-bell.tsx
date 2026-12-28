import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { NotificationsSheet } from '@/components/notifications-sheet';
import { filterNotifications, useNotificationPrefs } from '@/hooks/use-notification-prefs';
import { PressableScale } from '@/components/pressable-scale';
import { apiRequest } from '@/services/api-client';
import { useBrandColors, useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';
import { useFeature } from '@/hooks/use-feature-flags';

/** Chuông thông báo (kèm số chưa đọc và bảng thông báo). Nằm ở đầu tab Cá nhân, cạnh nút cài đặt. */
export function NotificationBell() {
  const colors = useColors();
  const brand = useBrandColors();
  const router = useRouter();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  // Dùng chung cache với tab Cá nhân / Khám phá; lỗi ở đây không chặn trang chủ.
  // Thông báo đến từ mạng xã hội (lời mời, bình chọn): admin tắt "Mạng xã hội" thì ẩn chuông.
  const socialOn = useFeature('social');
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social'), enabled: socialOn });
  const { prefs } = useNotificationPrefs();
  // Nhóm thông báo đã tắt trong Cài đặt → Thông báo thì không hiện và không tính vào số chưa đọc.
  const notifications = filterNotifications(social.data?.notifications ?? [], prefs);
  const unread = notifications.filter((item) => !item.read).length;
  // T10: lời mời kết bạn mở thẳng mục Bạn bè (có lời mời đã nhận), không phải Bảng tin.
  const openFriends = () => {
    setNotificationsOpen(false);
    router.navigate({ pathname: '/(tabs)/friends', params: { mode: 'friends' } });
  };
  // T14: mở đúng bình chọn của thông báo, như web /bang-tin?poll=<id>.
  const openPolls = (pollId?: string) => {
    setNotificationsOpen(false);
    if (pollId) router.push({ pathname: '/polls', params: { poll: pollId } });
    else router.push('/polls');
  };

  if (!socialOn) return null;
  return (
    <>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={unread ? t('Thông báo, {0} chưa đọc', unread) : t('Thông báo')}
        hitSlop={8}
        scaleTo={0.88}
        style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
        onPress={() => { setNotificationsOpen(true); void social.refetch(); }}>
        <AppIcon name="bell" size={26} color={brand.primary} />
        {unread > 0 && <View style={{ position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.sparkle, borderWidth: 2, borderColor: colors.background }}>
          <AppText selectable={false} style={{ fontSize: 10, lineHeight: 12, fontWeight: '800', color: colors.onBrand }}>{unread > 9 ? '9+' : unread}</AppText>
        </View>}
      </PressableScale>
      <NotificationsSheet
        visible={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onOpenFriends={openFriends}
        onOpenPolls={openPolls}
      />
    </>
  );
}
