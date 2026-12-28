import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import NetInfo from '@react-native-community/netinfo';
import { focusManager, onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { initObservability, withObservability } from '@/services/observability';
import { queryClient, switchQueryAccount } from '@/services/query-client';
import { SchemeProvider, useColors, useResolvedScheme } from '@/theme';
import { ModalCloseButton } from '@/components/modal-close-button';
import { t } from '@/i18n';
import { AppDialogHost } from '@/components/app-dialog';
import { PublishStatus } from '@/components/publish-status';
import { GuideHost } from '@/components/guide/guide-host';

// Bật theo dõi lỗi sớm nhất có thể; không có EXPO_PUBLIC_SENTRY_DSN thì không làm gì.
initObservability();
SplashScreen.preventAutoHideAsync();

// Mất mạng thì tạm dừng tải; có mạng lại thì React Query tự tải lại các màn đang mở.
// `isConnected` còn null lúc mới mở app: coi như có mạng để không chặn lượt tải đầu.
onlineManager.setEventListener((setOnline) => NetInfo.addEventListener((state) => {
  setOnline(state.isConnected !== false);
}));

function RootNavigator() {
  const colors = useColors();
  const scheme = useResolvedScheme();
  const { ready, session } = useAuth();
  const userId = session?.user.id ?? null;
  // Gọi ngay lúc vẽ, không đợi useEffect: màn của người mới đọc cache trước khi effect ở đây chạy.
  switchQueryAccount(userId);

  useEffect(() => {
    focusManager.setFocused(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.background);
    if (ready) void SplashScreen.hideAsync();
  }, [ready, colors.background]);
  if (!ready) return null;
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.label,
      background: colors.background,
      card: colors.surface,
      text: colors.label,
      border: colors.separator,
      notification: colors.destructive,
    },
  };
  return (
    <ThemeProvider value={theme}>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      <Stack screenOptions={{ headerShadowVisible: false }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false }} />
        {/* Hết phiên ở bất kỳ màn nào cần đăng nhập thì quay về màn đăng nhập. */}
        <Stack.Protected guard={Boolean(session)}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="plans" options={{ title: t('Gói đăng ký'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="settings/index" options={{ title: t('Cài đặt'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="settings/account" options={{ title: t('Hồ sơ và đăng nhập'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/privacy" options={{ title: t('Quyền riêng tư'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/appearance" options={{ title: t('Giao diện và ngôn ngữ'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/notifications" options={{ title: t('Thông báo'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/permissions" options={{ title: t('Quyền trên thiết bị'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/style" options={{ title: t('Gu phối đồ'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/data" options={{ title: t('Dữ liệu của bạn'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="settings/about" options={{ title: t('Giới thiệu và hỗ trợ'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="live-preview" options={{ title: t('Thử trực tiếp'), headerBackTitle: t('Phòng thử') }} />
          <Stack.Screen name="compare" options={{ title: t('Xem outfit'), headerBackTitle: t('Phòng thử'), gestureEnabled: false }} />
          <Stack.Screen name="share-card" options={{ title: t('Chia sẻ outfit'), headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="wardrobe-insights" options={{ title: t('Thống kê tủ đồ'), headerBackTitle: t('Tủ đồ') }} />
          <Stack.Screen name="polls" options={{ title: t('Bình chọn'), headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="poll-create" options={{ title: t('Tạo bình chọn'), presentation: 'modal', headerRight: () => <ModalCloseButton label={t('Huỷ')}/> }} />
          <Stack.Screen name="post-create" options={{ title: t('Đăng ảnh'), presentation: 'modal', headerRight: () => <ModalCloseButton label={t('Huỷ')}/> }} />
          <Stack.Screen name="report" options={{ title: t('Báo cáo nội dung'), presentation: 'modal', headerLeft: () => <ModalCloseButton label={t('Huỷ')}/> }} />
          <Stack.Screen name="scan" options={{ title: t('Mã QR kết bạn'), headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="follows" options={{ title: t('Theo dõi'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="user/[id]" options={{ title: t('Hồ sơ'), headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="koc-post/[id]" options={{ title: t('Bài KOC'), headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="image-viewer" options={{ title: t('Xem ảnh'), presentation: 'fullScreenModal', animation: 'fade', headerLeft: () => <ModalCloseButton/> }} />
        </Stack.Protected>
      </Stack>
      {userId ? <GuideHost userId={userId}/> : null}
      {userId ? <PublishStatus userId={userId}/> : null}
      <AppDialogHost/>
    </ThemeProvider>
  );
}

function RootLayout() {
  return <GestureHandlerRootView style={{ flex: 1 }}>
    <SchemeProvider><QueryClientProvider client={queryClient}><AuthProvider><RootNavigator /></AuthProvider></QueryClientProvider></SchemeProvider>
  </GestureHandlerRootView>;
}

export default withObservability(RootLayout);
