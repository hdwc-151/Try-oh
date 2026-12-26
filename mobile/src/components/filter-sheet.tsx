import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppIcon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { t } from '@/i18n';

export type FilterSection = { id: string; label?: string; options: { id: string; label: string; count?: number }[] };

/** Nút mở bảng lọc; đang lọc (`active`) thì tô màu và hiện tên nhóm đang chọn. */
export function FilterButton({ label, active = false, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityLabel={t('Lọc: {0}', label)}
    onPress={() => { haptic.select(); onPress(); }}
    scaleTo={0.96}
    style={{ flexShrink: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, paddingHorizontal: spacing.sm + 6, borderRadius: radius.full, borderWidth: 1, borderColor: active ? brand.primary : colors.separator, backgroundColor: active ? brand.primary : colors.surface }}>
    <AppIcon name="filter" size={18} color={active ? colors.onBrand : brand.primary}/>
    <AppText selectable={false} variant="caption" numberOfLines={1} style={{ flexShrink: 1, color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
  </PressableScale>;
}

/** Bảng lọc trượt từ dưới lên: chọn một nhóm là áp dụng và đóng ngay. */
export function FilterSheet({ visible, title, sections, value, onChange, onClose }: {
  visible: boolean;
  title: string;
  sections: FilterSection[];
  value: string;
  onChange: (id: string) => void;
  onClose: () => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  return <BottomSheet visible={visible} title={title} onClose={onClose}>
    {sections.map((section) => <View key={section.id} style={{ gap: spacing.sm }}>
      {section.label && <AppText variant="caption" style={{ color: colors.secondaryLabel, fontWeight: '700' }}>{section.label}</AppText>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {section.options.map((option) => {
          const active = option.id === value;
          return <PressableScale
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => { haptic.select(); onChange(option.id); onClose(); }}
            scaleTo={0.96}
            style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, paddingHorizontal: spacing.md, borderRadius: radius.full, backgroundColor: active ? brand.primary : colors.surface }}>
            <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{option.label}</AppText>
            {option.count !== undefined && <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.secondaryLabel }}>{option.count}</AppText>}
          </PressableScale>;
        })}
      </View>
    </View>)}
  </BottomSheet>;
}
