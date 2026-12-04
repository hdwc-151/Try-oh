import { Stack } from 'expo-router/stack';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { languageUi } from '../../../../../src/shared/wardrobe/ui-language';

export default function WardrobeLayout() {
  const { language } = useWardrobeLanguage();
  return <Stack screenOptions={{ headerShown: false }}><Stack.Screen name="index" options={{ title: languageUi[language].wardrobe }}/></Stack>;
}
