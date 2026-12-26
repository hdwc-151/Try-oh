import { Stack } from 'expo-router/stack';
import { t } from '@/i18n';

export default function WardrobeLayout() {
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="index" options={{ title: t('Tủ đồ') }}/></Stack>;
}
