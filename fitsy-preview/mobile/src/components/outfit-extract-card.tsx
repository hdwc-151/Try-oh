import { Image } from 'expo-image';
import { ActivityIndicator, ScrollView, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { protectedImageSource } from '@/services/api-client';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Garment } from '@/types/api';
import { extractPhotoCopy, intakeCopy, wardrobeBatchCopy } from '../../../src/shared/wardrobe/intake-copy';
import type { WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';

type OutfitExtractCardProps = {
  extracting: boolean;
  /** Tủ đầy theo gói: không cho tách thêm. */
  full: boolean;
  maxItems: number;
  recent: Garment[];
  accessToken: string | undefined;
  onCapture: () => void;
  onPick: () => void;
  language: WardrobeLanguage;
  sourceBusy?: boolean;
  /** Thêm đúng 1 món theo loại (ảnh có lộ món khác cũng bỏ qua). */
  onAddSingle: () => void;
  onOpenGarment: (garment: Garment) => void;
};

/**
 * Mục riêng trong Tủ đồ: chụp hoặc chọn ảnh một bộ đang mặc, AI nhận ra từng món
 * (áo, quần, giày, phụ kiện…) rồi tạo ảnh sản phẩm và thêm thẳng vào tủ.
 */
export function OutfitExtractCard({ extracting, full, maxItems, recent, accessToken, onCapture, onPick, language, sourceBusy, onAddSingle, onOpenGarment }: OutfitExtractCardProps) {
  const brand = useBrandColors();
  const copy = extractPhotoCopy[language];
  const { width, fontScale } = useWindowDimensions();
  const wide = width >= 390 && fontScale <= 1.2;
  return <View style={{ gap: spacing.md, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
        <AppIcon name="sparkles" size={22} color={brand.primary}/>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">{copy.heading}</AppText>
        <AppText variant="caption">{copy.intro(maxItems)}</AppText>
      </View>
    </View>

    {extracting
      ? <Animated.View entering={FadeIn.duration(220)} accessibilityRole="progressbar" accessibilityLabel={copy.working} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}>
          <ActivityIndicator color={brand.primary as string}/>
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="headline">{copy.working}</AppText>
            <AppText variant="caption">{copy.wait}</AppText>
          </View>
        </Animated.View>
      : <View style={{ flexDirection: wide ? 'row' : 'column', gap: spacing.sm }}>
          <AppButton title={copy.camera} icon="camera" disabled={full || sourceBusy} onPress={onCapture} style={wide ? { flex: 1 } : undefined}/>
          <AppButton title={intakeCopy[language].choose} icon="photo" variant="secondary" disabled={full || sourceBusy} onPress={onPick} style={wide ? { flex: 1 } : undefined}/>
        </View>}

    {!extracting && (full
      ? <AppText variant="caption" style={{ color: colors.destructive }}>{copy.full}</AppText>
      : <AppText variant="caption">{wardrobeBatchCopy[language].hint}</AppText>)}

    {!extracting && !full && <PressableScale
      accessibilityRole="button"
      accessibilityLabel={copy.single}
      accessibilityState={{ disabled: sourceBusy }}
      disabled={sourceBusy}
      onPress={onAddSingle}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator }}>
      <AppIcon name="plus" size={18} color={brand.primary}/>
      <View style={{ flex: 1 }}>
        <AppText variant="body" style={{ fontWeight: '700', color: colors.label }}>{copy.single}</AppText>
        <AppText variant="caption">{copy.singleHint}</AppText>
      </View>
      <AppIcon name="chevronRight" size={18} color={colors.secondaryLabel}/>
    </PressableScale>}

    {recent.length > 0 && <Animated.View entering={FadeIn.duration(220)} style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ fontWeight: '700', color: colors.secondaryLabel }}>{copy.recent}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {recent.map((garment) => <PressableScale
          key={garment.id}
          accessibilityRole="button"
          accessibilityLabel={'Sửa ' + garment.name}
          onPress={() => onOpenGarment(garment)}
          style={{ width: 92, gap: 4 }}>
          <Image
            source={protectedImageSource(garment.frontProcessedUrl || garment.frontOriginalUrl, accessToken, 320)}
            style={{ width: 92, height: 92, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}
            contentFit="contain"
            transition={200}
          />
          <AppText variant="caption" numberOfLines={1} style={{ color: colors.label }}>{garment.name}</AppText>
        </PressableScale>)}
      </ScrollView>
    </Animated.View>}
  </View>;
}
