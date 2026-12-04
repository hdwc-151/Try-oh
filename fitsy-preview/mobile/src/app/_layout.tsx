import { DefaultTheme, ThemeProvider } from 'expo-router';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthProvider, useAuth } from '@/providers/auth-provider';
import { ApiError } from '@/services/api-client';
import { initObservability, withObservability } from '@/services/observability';
import { colors } from '@/theme';
import { ModalCloseButton } from '@/components/modal-close-button';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { languageUi } from '../../../src/shared/wardrobe/ui-language';
import { policyCopy } from '../../../src/shared/account/policy-catalog';

// Bật theo dõi lỗi sớm nhất có thể; không có EXPO_PUBLIC_SENTRY_DSN thì không làm gì.
initObservability();
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && ['network_error', 'request_timeout'].includes(error.code ?? '')) return false;
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 1;
      },
      refetchOnReconnect: true,
      refetchOnWindowFocus: true,
    },
  },
});

function RootNavigator() {
  const { ready, session } = useAuth();
  const { language } = useWardrobeLanguage();
  const labels = languageUi[language];
  const userId = session?.user.id ?? null;
  // Đổi tài khoản hoặc đăng xuất: bỏ toàn bộ dữ liệu đã tải của người trước,
  // tránh người sau thoáng thấy tủ đồ/ảnh của người trước trong cache.
  const previousUserId = useRef(userId);
  useEffect(() => {
    if (previousUserId.current !== userId) {
      if (previousUserId.current !== null) queryClient.clear();
      previousUserId.current = userId;
    }
  }, [userId]);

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
  }, [ready]);
  if (!ready) return null;
  const theme = {
    ...DefaultTheme,
    colors: {
      ...DefaultTheme.colors,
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
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShadowVisible: false }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="auth" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="auth-callback" options={{ headerShown: false }} />
        <Stack.Screen name="reset-password" options={{ headerShown: false }} />
        {/* Hết phiên ở bất kỳ màn nào cần đăng nhập thì quay về màn đăng nhập. */}
        <Stack.Protected guard={Boolean(session)}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen name="plans" options={{ title: labels.plans, headerBackTitle: labels.profile }} />
          <Stack.Screen name="settings" options={{ title: labels.settings, headerBackTitle: labels.profile }} />
          <Stack.Screen name="policies" options={{ title: policyCopy[language].title, headerBackTitle: labels.settings }} />
          <Stack.Screen name="live-preview" options={{ title: 'Thử trực tiếp', headerBackTitle: 'Phòng thử' }} />
          <Stack.Screen name="compare" options={{ title: 'Trước / Sau', presentation: 'fullScreenModal', animation: 'fade', headerLeft: () => <ModalCloseButton/> }} />
          <Stack.Screen name="share-card" options={{ title: 'Chia sẻ outfit', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="starter-closet" options={{ title: labels.quick, headerBackTitle: labels.wardrobe }} />
          <Stack.Screen name="wardrobe-insights" options={{ title: 'Thống kê tủ đồ', headerBackTitle: 'Tủ đồ' }} />
          <Stack.Screen name="polls" options={{ title: 'Bình chọn', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="poll-create" options={{ title: 'Tạo bình chọn', presentation: 'modal', headerLeft: () => <ModalCloseButton label="Huỷ"/> }} />
          <Stack.Screen name="scan" options={{ title: 'Mã QR kết bạn', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="follows" options={{ title: 'Theo dõi', headerBackTitle: 'Hồ sơ' }} />
          <Stack.Screen name="user/[id]" options={{ title: 'Hồ sơ', headerBackTitle: 'Quay lại' }} />
          <Stack.Screen name="image-viewer" options={{ title: 'Xem ảnh', presentation: 'fullScreenModal', animation: 'fade', headerLeft: () => <ModalCloseButton/> }} />
        </Stack.Protected>
      </Stack>
    </ThemeProvider>
  );
}

function RootLayout() {
  return <GestureHandlerRootView style={{ flex: 1 }}>
    <QueryClientProvider client={queryClient}><AuthProvider><RootNavigator /></AuthProvider></QueryClientProvider>
  </GestureHandlerRootView>;
}

export default withObservability(RootLayout);
