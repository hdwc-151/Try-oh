import { Stack } from 'expo-router/stack';
import { t } from '@/i18n';

export default function FriendsLayout() {
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="index" options={{ title: t('Khám phá') }}/></Stack>;
}
