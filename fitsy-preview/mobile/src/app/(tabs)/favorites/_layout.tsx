import { Stack } from 'expo-router/stack';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { languageUi } from '../../../../../src/shared/wardrobe/ui-language';

export default function FavoritesLayout() {
  const { language } = useWardrobeLanguage();
  return <Stack screenOptions={{ headerLargeTitleEnabled: true, headerShadowVisible: false }}><Stack.Screen name="index" options={{ title: languageUi[language].outfits }}/></Stack>;
}
