import { View } from 'react-native';

import { SettingsCard, SettingsScreen, SwitchRow } from '@/components/settings-ui';
import { NOTIFICATION_GROUPS, useNotificationPrefs } from '@/hooks/use-notification-prefs';
import { useAccountRole } from '@/hooks/use-account-role';
import { spacing } from '@/theme';
import { t } from '@/i18n';

export default function NotificationSettingsRoute() {
  const { prefs, setPref } = useNotificationPrefs();
  // Role trong app (không phải `user.role` của Supabase, luôn là 'authenticated').
  const role = useAccountRole();
  // Nhóm "Duyệt bài và sản phẩm" chỉ có với KOC/quản trị viên (giống web: chưa biết role thì ẩn).
  const groups = NOTIFICATION_GROUPS.filter((group) => group.key !== 'reviews' || (role !== undefined && role !== 'user'));
  return <SettingsScreen>
    <SettingsCard title={t('Thông báo trong app')}>
      <View style={{ gap: spacing.lg }}>
        {groups.map((group) => (
          <SwitchRow
            key={group.key}
            title={t(group.title)}
            value={prefs[group.key]}
            onChange={(next) => setPref(group.key, next)}
          />
        ))}
      </View>
    </SettingsCard>
  </SettingsScreen>;
}
