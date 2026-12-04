import { Platform, Pressable, View, useColorScheme } from 'react-native';
import { AppText } from '@/components/app-text';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { colors, radius, spacing } from '@/theme';
import { languageUi, wardrobeLanguages, type WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';

export function SettingsLanguage() {
  const { language, setLanguage } = useWardrobeLanguage();
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#f7f5fa' : colors.label;
  const line = dark ? '#5a5463' : colors.separator;
  const surface = dark ? '#24212c' : colors.surface;
  const selectedFill = dark ? '#3e305f' : '#eee9fb';
  return <View style={{ gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: line, borderRadius: radius.xl, backgroundColor: surface }}>
    <AppText accessibilityRole="header" accessibilityLanguage={language} variant="headline" style={{ color: ink }}>
      {languageUi[language].language}
    </AppText>
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {(Object.entries(wardrobeLanguages) as [WardrobeLanguage, string][]).map(([value, label]) => (
        <Pressable key={value} accessibilityRole="radio" accessibilityLanguage={value} accessibilityState={{ checked: value === language }}
          onPress={() => setLanguage(value)}
          style={{ minHeight: Platform.OS === 'android' ? 48 : 44, justifyContent: 'center', paddingHorizontal: spacing.md,
            borderRadius: radius.full, borderWidth: 1, borderColor: value === language ? ink : line, backgroundColor: value === language ? selectedFill : surface }}>
          <AppText selectable={false} variant="subhead" style={{ color: ink }}>{label}</AppText>
        </Pressable>
      ))}
    </View>
  </View>;
}
