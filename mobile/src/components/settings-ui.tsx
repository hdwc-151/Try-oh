import type { ReactNode } from 'react';
import { Switch, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';

export type Feedback = { tone: 'error' | 'success'; text: string } | null;

/** Khung cuộn chung của các màn Cài đặt. */
export function SettingsScreen({ children }: { children: ReactNode }) {
  const colors = useColors();
  return (
    <KeyboardScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md, backgroundColor: colors.background }}>
      {children}
    </KeyboardScrollView>
  );
}

export function SettingsCard({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }}>
      {title && <AppText variant="headline">{title}</AppText>}
      {children}
    </View>
  );
}

/** Nhóm các dòng điều hướng, kiểu danh sách Cài đặt của hệ điều hành. */
export function SettingsGroup({ title, children }: { title?: string; children: ReactNode }) {
  const colors = useColors();
  return (
    <View style={{ gap: spacing.xs }}>
      {title && <AppText variant="caption" style={{ paddingHorizontal: spacing.sm, textTransform: 'uppercase', letterSpacing: 0.6 }}>{title}</AppText>}
      <View style={{ borderWidth: 1, borderColor: colors.separator, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, overflow: 'hidden' }}>
        {children}
      </View>
    </View>
  );
}

export function SettingsRow({ icon, title, value, onPress, destructive = false, last = false }: {
  icon: AppIconName;
  title: string;
  value?: string;
  onPress: () => void;
  destructive?: boolean;
  last?: boolean;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const tint = destructive ? colors.destructive : brand.primary;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={value ? `${title}, ${value}` : title}
      onPress={() => { haptic.light(); onPress(); }}
      scaleTo={0.98}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: 52,
        paddingHorizontal: spacing.md,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: colors.separator,
      }}>
      <View style={{ width: 32, height: 32, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: destructive ? colors.destructiveBackground : brand.secondary }}>
        <AppIcon name={icon} size={18} color={tint}/>
      </View>
      <AppText selectable={false} variant="body" style={{ flex: 1, color: destructive ? colors.destructive : colors.label }}>{title}</AppText>
      {value && <AppText selectable={false} variant="subhead" numberOfLines={1} style={{ maxWidth: '40%' }}>{value}</AppText>}
      {!destructive && <AppIcon name="chevronRight" size={16} color={colors.secondaryLabel}/>}
    </PressableScale>
  );
}

export function SwitchRow({ title, detail, value, onChange, disabled = false }: { title: string; detail?: string; value: boolean; onChange: (next: boolean) => void; disabled?: boolean }) {
  const colors = useColors();
  const brand = useBrandColors();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">{title}</AppText>
        {detail && <AppText variant="caption">{detail}</AppText>}
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        disabled={disabled}
        onValueChange={(next) => { haptic.select(); onChange(next); }}
        trackColor={{ false: colors.separator, true: brand.accent }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

export function ChoiceRow<T extends string>({
  value,
  choices,
  onChange,
}: {
  value: T;
  choices: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {choices.map(([choice, label]) => {
        const selected = value === choice;
        return (
          <PressableScale
            key={choice}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => { haptic.select(); onChange(choice); }}
            scaleTo={0.95}
            style={{
              paddingHorizontal: spacing.md,
              paddingVertical: 10,
              borderWidth: 1,
              borderColor: selected ? colors.label : colors.separator,
              borderRadius: radius.full,
              backgroundColor: selected ? colors.label : colors.surface,
            }}>
            <AppText selectable={false} variant="caption" style={{ color: selected ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

export function FeedbackMessage({ feedback, onDismiss }: { feedback: Feedback; onDismiss?: () => void }) {
  if (!feedback) return null;
  return <Notice key={feedback.text} tone={feedback.tone} text={feedback.text} onDismiss={feedback.tone === 'success' ? onDismiss : undefined} autoHideMs={feedback.tone === 'success' ? 4000 : undefined}/>;
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
