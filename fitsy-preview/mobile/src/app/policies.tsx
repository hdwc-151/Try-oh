import { useState } from 'react';
import { Pressable, ScrollView, View, useColorScheme } from 'react-native';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { colors, radius, spacing } from '@/theme';
import { policyCopy, policyTopics, type PolicyTopic } from '../../../src/shared/account/policy-catalog';

export default function PoliciesRoute() {
  const { language } = useWardrobeLanguage();
  const copy = policyCopy[language];
  const dark = useColorScheme() === 'dark';
  const [open, setOpen] = useState<PolicyTopic>();
  const ink = dark ? '#f5f4f1' : colors.label;
  const border = dark ? '#464643' : colors.separator;
  return (
    <ScrollView style={{ backgroundColor: dark ? '#191b19' : colors.background }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl, gap: spacing.md }}>
      <AppText variant="subhead" style={{ color: ink }}>{copy.intro}</AppText>
      {policyTopics.map(topic => (
        <View key={topic} style={{ borderWidth: 1, borderColor: border, borderRadius: radius.lg, backgroundColor: dark ? '#232523' : colors.surface }}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === topic }}
            onPress={() => setOpen(current => current === topic ? undefined : topic)}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, gap: spacing.sm }}>
            <AppText variant="headline" style={{ color: ink, flex: 1 }}>{copy.topics[topic].title}</AppText>
            <AppIcon name="chevronRight" size={16} color={ink} />
          </Pressable>
          {open === topic && <View style={{ gap: spacing.sm, borderTopWidth: 1, borderColor: border, padding: spacing.md }}>
            {copy.topics[topic].points.map(point => <AppText key={point} variant="subhead" style={{ color: ink }}>{point}</AppText>)}
          </View>}
        </View>
      ))}
    </ScrollView>
  );
}
