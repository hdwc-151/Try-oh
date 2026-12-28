import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { SettingsGroup, SettingsRow, SettingsScreen } from '@/components/settings-ui';
import { useIsKoc } from '@/hooks/use-account-role';
import { useHasPassword } from '@/hooks/use-has-password';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { guide } from '@/services/guide-store';
import { schemeLabels, spacing, useBrandColors, useSchemePreference } from '@/theme';
import type { PlanSnapshot } from '@/types/api';
import { appLanguage, t } from '@/i18n';
import { wardrobeLanguages } from '../../../../src/shared/wardrobe/ui-language';
import { showDialog } from '@/components/app-dialog';

/** Màn Cài đặt chính: danh sách mục, mỗi mục mở một màn con trong `settings/`. */
export default function SettingsRoute() {
  const auth = useAuth();
  const brand = useBrandColors();
  const hasPassword = useHasPassword();
  const isKoc = useIsKoc();
  const { preference } = useSchemePreference();
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const [signingOut, setSigningOut] = useState(false);

  const runSignOut = (everywhere: boolean) => {
    setSigningOut(true);
    void auth.signOut({ everywhere })
      .catch((error: unknown) => showDialog(
        everywhere ? t('Đăng xuất mọi thiết bị') : t('Đăng xuất'),
        error instanceof Error ? error.message : t('Không thể đăng xuất.'),
      ))
      .finally(() => setSigningOut(false));
  };

  const signOut = () => showDialog(
    t('Đăng xuất khỏi Try-oh?'),
    hasPassword ? t('Bạn có thể đăng nhập lại bất cứ lúc nào bằng email và mật khẩu.') : t('Bạn có thể đăng nhập lại bất cứ lúc nào bằng tài khoản Google.'),
    [
      { text: t('Huỷ'), style: 'cancel' },
      { text: t('Đăng xuất'), style: 'destructive', onPress: () => runSignOut(false) },
    ],
  );

  // Như web: thu hồi phiên trên mọi thiết bị đang đăng nhập tài khoản này, kể cả máy này.
  const signOutEverywhere = () => showDialog(
    t('Đăng xuất khỏi mọi thiết bị?'),
    t('Các thiết bị khác sẽ bị đăng xuất trong vòng khoảng 1 giờ.'),
    [
      { text: t('Huỷ'), style: 'cancel' },
      { text: t('Đăng xuất mọi thiết bị'), style: 'destructive', onPress: () => runSignOut(true) },
    ],
  );

  return <SettingsScreen>
    {auth.user?.email && <AppText variant="subhead" style={{ paddingHorizontal: spacing.sm }}>{t('Đăng nhập với {0}', auth.user.email)}</AppText>}

    <SettingsGroup title={t('Tài khoản')}>
      <SettingsRow icon="person" title={t('Hồ sơ và đăng nhập')} onPress={() => router.push('/settings/account')}/>
      <SettingsRow icon="lock" title={t('Quyền riêng tư')} onPress={() => router.push('/settings/privacy')}/>
      <SettingsRow icon="card" title={t('Gói đăng ký')} value={plans.data?.current.planName} onPress={() => router.push('/plans')} last/>
    </SettingsGroup>

    <SettingsGroup title={t('Ứng dụng')}>
      <SettingsRow icon="moon" title={t('Giao diện và ngôn ngữ')} value={`${t(schemeLabels[preference])} · ${wardrobeLanguages[appLanguage()]}`} onPress={() => router.push('/settings/appearance')}/>
      <SettingsRow icon="bell" title={t('Thông báo')} onPress={() => router.push('/settings/notifications')}/>
      {Platform.OS !== 'web' && <SettingsRow icon="camera" title={t('Quyền trên thiết bị')} onPress={() => router.push('/settings/permissions')}/>}
      <SettingsRow icon="sparkles" title={t('Gu phối đồ')} onPress={() => router.push('/settings/style')} last/>
    </SettingsGroup>

    <SettingsGroup title={t('Dữ liệu và hỗ trợ')}>
      <SettingsRow icon="download" title={t('Dữ liệu và xoá tài khoản')} onPress={() => router.push('/settings/data')}/>
      {!isKoc && <SettingsRow icon="checkboxOn" title={t('Bảng việc bắt đầu')} onPress={() => { guide.open(); router.navigate('/(tabs)/home'); }}/>}
      <SettingsRow icon="info" title={t('Giới thiệu và hỗ trợ')} onPress={() => router.push('/settings/about')} last/>
    </SettingsGroup>

    <SettingsGroup>
      {signingOut
        ? <View style={{ minHeight: 52, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color={brand.primary}/></View>
        : <>
          <SettingsRow icon="logout" title={t('Đăng xuất')} destructive onPress={signOut}/>
          <SettingsRow icon="logout" title={t('Đăng xuất mọi thiết bị')} destructive onPress={signOutEverywhere} last/>
        </>}
    </SettingsGroup>
  </SettingsScreen>;
}
