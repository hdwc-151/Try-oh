import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { FitsyWordmark } from '@/components/fitsy-mark';
import { NotificationsSheet } from '@/components/notifications-sheet';
import { PressableScale } from '@/components/pressable-scale';
import { apiRequest } from '@/services/api-client';
import { colors, spacing, useBrandColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';

/** Header của các tab chính: chữ Fitsy và chuông thông báo. */
export function AppHeader() {
  const brand = useBrandColors();
  const router = useRouter();
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  // Dùng chung cache với tab Cá nhân / Khám phá; lỗi ở đây không chặn trang chủ.
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const notifications = social.data?.notifications ?? [];
  const unread = notifications.filter((item) => !item.read).length;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md }}>
      <FitsyWordmark size={32} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
          hitSlop={8}
          scaleTo={0.88}
          style={{ minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
          onPress={() => { setNotificationsOpen(true); void social.refetch(); }}>
          <AppIcon name="bell" size={26} color={brand.primary} />
          {unread > 0 && <View style={{ position: 'absolute', top: 2, right: 2, minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.sparkle, borderWidth: 2, borderColor: colors.background }}>
            <AppText selectable={false} style={{ fontSize: 10, lineHeight: 12, fontWeight: '800', color: colors.onBrand }}>{unread > 9 ? '9+' : unread}</AppText>
          </View>}
        </PressableScale>
      </View>
      <NotificationsSheet
        visible={notificationsOpen}
        notifications={notifications}
        onClose={() => setNotificationsOpen(false)}
        onOpenFriends={() => { setNotificationsOpen(false); router.navigate('/(tabs)/friends'); }}
        onOpenPolls={() => { setNotificationsOpen(false); router.push('/polls'); }}
      />
    </View>
  );
}
