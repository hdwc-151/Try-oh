import { Image } from 'expo-image';
import { useEffect, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { GuideTarget } from '@/components/guide/guide-target';
import { AppIcon } from '@/components/icon';
import { protectedImageSource } from '@/services/api-client';
import { guide } from '@/services/guide-store';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment } from '@/types/api';
import { t } from '@/i18n';

/** Khung nổi ở đáy màn khi đang chọn: `children` là hàng nút, `above` là phần xem nhanh phía trên. */
export function SelectionBar({ above, children }: { above?: ReactNode; children: ReactNode }) {
  const colors = useColors();
  // Nút thu nhỏ của bảng việc nằm cùng mép dưới: nhường chỗ khi thanh này đang hiện.
  useEffect(() => guide.quiet(), []);
  return <Animated.View
    entering={FadeInDown.duration(200)}
    exiting={FadeOut.duration(140)}
    style={{ position: 'absolute', left: spacing.md, right: spacing.md, bottom: spacing.lg, gap: spacing.sm, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.separator, boxShadow: '0 8px 24px rgba(20, 26, 60, 0.18)' }}>
    {above}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>{children}</View>
  </Animated.View>;
}

/** Thanh chọn đồ để phối: thấy ngay các món đã chọn dù chúng thuộc nhóm lọc khác, chạm món để bỏ. */
export function PickBar({ picked, max, note, accessToken, onRemove, onCancel, onDone }: {
  picked: Garment[];
  max: number;
  note: string | null;
  accessToken?: string;
  onRemove: (item: Garment) => void;
  onCancel: () => void;
  onDone: () => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  return <SelectionBar above={<View style={{ gap: spacing.xs }}>
    <AppText variant="caption" accessibilityLiveRegion="polite" style={{ paddingHorizontal: spacing.xs, color: colors.label, fontWeight: '700' }}>
      {note ?? (picked.length > 0 ? t('Đã chọn {0}/{1} món', picked.length, max) : t('Chạm các món bạn muốn phối với nhau.'))}
    </AppText>
    {picked.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingHorizontal: spacing.xs, paddingTop: 6 }}>
      {picked.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={t('Bỏ chọn {0}', item.name)} hitSlop={4} onPress={() => onRemove(item)}>
        <Image source={protectedImageSource(item.frontProcessedUrl || item.frontOriginalUrl, accessToken, 320)} style={{ width: 48, height: 48, borderRadius: radius.md, backgroundColor: colors.groupedBackground }} contentFit="contain"/>
        <View style={{ position: 'absolute', top: -5, right: -5, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary }}>
          <AppIcon name="close" size={10} color={colors.onBrand}/>
        </View>
      </Pressable>)}
    </ScrollView>}
  </View>}>
    <AppButton compact title={t('Huỷ')} variant="secondary" onPress={onCancel} style={{ flex: 1 }}/>
    <GuideTarget id={picked.length > 0 ? 'try-done' : undefined} press={onDone} style={{ flex: 2 }}>
      <AppButton compact title={picked.length > 0 ? t('Phối {0} món', picked.length) : t('Phối đồ')} icon="sparkles" disabled={picked.length === 0} onPress={onDone}/>
    </GuideTarget>
  </SelectionBar>;
}
