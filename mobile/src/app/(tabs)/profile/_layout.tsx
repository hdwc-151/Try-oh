import { Stack } from 'expo-router/stack';
import { t } from '@/i18n';

/** Nút chuông và cài đặt nằm ngay trong màn Cá nhân (không dùng thanh tiêu đề). */
export default function ProfileLayout() {
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="index" options={{ title: t('Cá nhân') }}/></Stack>;
}
