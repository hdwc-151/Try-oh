import { View } from 'react-native';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { wardrobePagingCopy } from '../../../src/shared/wardrobe/intake-copy';
import { WARDROBE_PAGE_SIZES, wardrobePageButtons, wardrobePageCount, type WardrobePageSize } from '../../../src/shared/wardrobe/pagination';
import type { WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';

type WardrobePaginationProps = {
  total: number;
  page: number;
  pageSize: WardrobePageSize;
  language: WardrobeLanguage;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: WardrobePageSize) => void;
};

/** Thanh phân trang của Tủ đồ: chọn 10/20/50/Tất cả món mỗi trang và chuyển trang. */
export function WardrobePagination({ total, page, pageSize, language, onPageChange, onPageSizeChange }: WardrobePaginationProps) {
  const colors = useColors();
  const brand = useBrandColors();
  const copy = wardrobePagingCopy[language];
  const count = wardrobePageCount(total, pageSize);

  const pill = (key: string, label: string, active: boolean, onPress: () => void, accessibilityLabel?: string) => <PressableScale
    key={key}
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    accessibilityState={{ selected: active }}
    onPress={onPress}
    style={{
      minWidth: 44, minHeight: 44, paddingHorizontal: spacing.sm, borderRadius: radius.full,
      alignItems: 'center', justifyContent: 'center', backgroundColor: active ? brand.primary : 'transparent',
    }}>
    <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{label}</AppText>
  </PressableScale>;

  const arrow = (icon: 'chevronLeft' | 'chevronRight', label: string, disabled: boolean, onPress: () => void) => <PressableScale
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.3 : 1 }}>
    <AppIcon name={icon} size={18} color={colors.label}/>
  </PressableScale>;

  return <View style={{ gap: spacing.sm, alignItems: 'center', paddingTop: spacing.sm }}>
    {count > 1 && <View accessibilityLabel={copy.pages} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' }}>
      {arrow('chevronLeft', copy.previous, page <= 1, () => onPageChange(page - 1))}
      {wardrobePageButtons(page, count).map((value, index) => value === 'gap'
        ? <AppText key={'gap-' + index} variant="caption" style={{ paddingHorizontal: 4, color: colors.secondaryLabel }}>…</AppText>
        : pill(String(value), String(value), value === page, () => onPageChange(value), copy.page(value)))}
      {arrow('chevronRight', copy.next, page >= count, () => onPageChange(page + 1))}
    </View>}
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={copy.perPage}
      style={{ flexDirection: 'row', padding: 2, borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
      {WARDROBE_PAGE_SIZES.map((size) => pill(String(size), size === 'all' ? copy.all : String(size), pageSize === size, () => onPageSizeChange(size)))}
    </View>
  </View>;
}
