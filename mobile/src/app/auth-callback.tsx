import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { useAuth } from '@/providers/auth-provider';
import { spacing, useColors } from '@/theme';
import { t } from '@/i18n';

export default function AuthCallbackRoute() {
  const colors = useColors();
  const { linkError, recoveryMode, session, staleInitialLink } = useAuth();
  // Mở màn này mà không có mã hợp lệ (hoặc xác minh treo) thì quay về đăng nhập, không kẹt vòng quay mãi.
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTimedOut(true), 90_000);
    return () => clearTimeout(timer);
  }, []);

  if (recoveryMode) return <Redirect href="/reset-password" />;
  if (session) return <Redirect href="/(tabs)/home" />;
  // Liên kết đã xử lý trước khi app tải lại (đổi ngôn ngữ) thì không còn gì để chờ.
  if (linkError || timedOut || staleInitialLink) return <Redirect href="/auth" />;

  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.label} />
      <AppText variant="subhead">{t('Đang xác minh tài khoản…')}</AppText>
    </View>
  );
}
