import { router } from 'expo-router';
import { Pressable, ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { ProfileAvatar, VerifiedBadge } from '@/components/profile-ui';
import { haptic } from '@/services/haptics';
import { kocTagLabel } from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { KocFeedOwner } from '@/types/api';
import { usernameHandle } from '../../../src/shared/social/username';
import { t } from '@/i18n';

/** Màu hổ phách cho nhãn "Có hoa hồng" (giống web). */
const amber = { background: '#FFF3D6', text: '#8A5300' } as const;

/** Nhãn "Có hoa hồng": KOC nhận hoa hồng khi người xem mua qua liên kết trong bài. */
export function CommissionBadge() {
  return <View
    accessible
    accessibilityLabel={t('Có hoa hồng')}
    style={{ alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.full, backgroundColor: amber.background }}>
    <AppText variant="caption" style={{ color: amber.text, fontWeight: '700' }}>{t('Có hoa hồng')}</AppText>
  </View>;
}

/** Nhãn "Món tương tự": sản phẩm gắn kèm không phải đúng món trong ảnh. */
export function SimilarBadge() {
  const colors = useColors();
  return <View style={{ alignSelf: 'flex-start', paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
    <AppText variant="caption" style={{ fontWeight: '700' }}>{t('Món tương tự')}</AppText>
  </View>;
}

/** Hàng thẻ phong cách / dịp của bài. */
export function KocTagPills({ tags }: { tags: string[] }) {
  const brand = useBrandColors();
  if (!tags.length) return null;
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
    {tags.map((tag) => <View key={tag} style={{ paddingHorizontal: spacing.sm + 2, paddingVertical: 4, borderRadius: radius.full, backgroundColor: brand.secondary }}>
      <AppText variant="caption" style={{ color: brand.accent, fontWeight: '700' }}>{kocTagLabel(tag)}</AppText>
    </View>)}
  </View>;
}

/** Ảnh đại diện, tên và dấu tích KOC; chạm mở trang cá nhân. */
export function KocOwnerLink({ owner, size = 36 }: { owner: KocFeedOwner; size?: number }) {
  const handle = usernameHandle(owner.username);
  return <Pressable
    accessibilityRole="link"
    accessibilityLabel={t('Xem trang cá nhân ') + owner.name}
    hitSlop={6}
    onPress={() => { haptic.select(); router.push({ pathname: '/user/[id]', params: { id: owner.id } }); }}
    style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, flexShrink: 1 }}>
    <ProfileAvatar path={owner.avatar} size={size}/>
    <View style={{ flexShrink: 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <AppText variant="body" numberOfLines={1} style={{ fontWeight: '700', flexShrink: 1 }}>{owner.name}</AppText>
        <VerifiedBadge size={15}/>
      </View>
      {handle && <AppText variant="caption" numberOfLines={1}>{handle}</AppText>}
    </View>
  </Pressable>;
}

export type ChipOption<T extends string> = { value: T; label: string };

/**
 * Hàng chip cuộn ngang. `selected` là mảng: một chip (lọc chính) hoặc nhiều chip (phong cách, dịp).
 * Chip đang chọn có nền đậm và đọc là "đã chọn" cho trình đọc màn hình.
 */
export function KocChipRow<T extends string>({ label, options, selected, onPress }: {
  label: string;
  options: readonly ChipOption<T>[];
  selected: readonly T[];
  onPress: (value: T) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  return <ScrollView
    horizontal
    accessibilityLabel={label}
    showsHorizontalScrollIndicator={false}
    contentContainerStyle={{ gap: spacing.xs, paddingHorizontal: spacing.md }}>
    {options.map((option) => {
      const active = selected.includes(option.value);
      return <Pressable
        key={option.value}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        accessibilityLabel={option.label}
        onPress={() => { haptic.select(); onPress(option.value); }}
        style={{
          minHeight: 36,
          justifyContent: 'center',
          paddingHorizontal: spacing.sm + 6,
          borderRadius: radius.full,
          borderWidth: 1,
          borderColor: active ? brand.primary : colors.separator,
          backgroundColor: active ? brand.primary : colors.surface,
        }}>
        <AppText variant="subhead" style={{ fontSize: 13, fontWeight: active ? '700' : '500', color: active ? colors.onBrand : colors.label }}>{option.label}</AppText>
      </Pressable>;
    })}
  </ScrollView>;
}
