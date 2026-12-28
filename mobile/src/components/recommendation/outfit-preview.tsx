import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { outfitScoreLabel, type RecommendedOutfit } from '@/services/recommendation';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment } from '@/types/api';
import { t } from '@/i18n';

type SlotCategory = 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes';
type TileCategory = SlotCategory | 'accessories';

type OutfitPreviewProps = {
  outfit: RecommendedOutfit;
  onSwapGarment: (slotCategory: SlotCategory) => void;
  canSwap?: boolean;
  /** Ô đang chờ máy chủ đổi món: hiện vòng chờ ở ô đó và khoá đổi món tới khi xong. */
  swappingSlot?: SlotCategory | null;
  /** Mở lại màn đã có dữ liệu: không chạy hiệu ứng hiện ảnh lần đầu (đổi món sau đó vẫn có hiệu ứng). */
  skipInitialAnimation?: boolean;
};

const CATEGORY_NAMES: Record<TileCategory, string> = {
  tops: t('áo'),
  onepiece: t('đồ một mảnh'),
  bottoms: t('quần/váy'),
  outerwear: t('áo khoác'),
  shoes: t('giày'),
  accessories: t('phụ kiện'),
};

/** Mỗi hàng tối đa 4 ô để vừa màn 320pt; bộ nhiều món xuống hàng, hiện đủ mọi món. */
const TILES_PER_ROW = 4;
const MAX_TILE = 96;

const tileStyle: ViewStyle = {
  maxWidth: MAX_TILE,
  minHeight: 44,
  aspectRatio: 1,
  borderRadius: radius.md,
  borderCurve: 'continuous',
  borderWidth: 1,
  overflow: 'hidden',
  alignItems: 'center',
  justifyContent: 'center',
};

export function OutfitPreview({ outfit, onSwapGarment, canSwap = true, swappingSlot = null, skipInitialAnimation = false }: OutfitPreviewProps) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const reduceMotion = useReducedMotion();
  // Lý do gợi ý dài dễ đẩy thẻ quá màn: mặc định chỉ hiện mức phù hợp, bấm Xem thêm mới hiện lý do.
  const [showDetail, setShowDetail] = useState(false);
  // Chỉ hiển thị đúng các ô thật sự có món; phụ kiện không đổi tại chỗ được.
  const entries: { category: TileCategory; garment: Garment }[] = [];
  if (outfit.slots.onepiece) entries.push({ category: 'onepiece', garment: outfit.slots.onepiece });
  if (outfit.slots.tops) entries.push({ category: 'tops', garment: outfit.slots.tops });
  if (outfit.slots.bottoms) entries.push({ category: 'bottoms', garment: outfit.slots.bottoms });
  if (outfit.slots.outerwear) entries.push({ category: 'outerwear', garment: outfit.slots.outerwear });
  if (outfit.slots.shoes) entries.push({ category: 'shoes', garment: outfit.slots.shoes });
  for (const accessory of outfit.slots.accessories ?? []) entries.push({ category: 'accessories', garment: accessory });

  // Lúc mở lại màn, bộ đầu tiên xuất hiện ngay không hiệu ứng. Từ lần đổi bộ đầu tiên trở đi
  // (đổi món, Bộ khác, quay lại bộ cũ) mọi món mới vào đều có hiệu ứng.
  const [skipFor, setSkipFor] = useState<string | null>(() => (skipInitialAnimation ? outfit.id : null));
  if (skipFor !== null && skipFor !== outfit.id) setSkipFor(null);
  const animateTile = !reduceMotion && skipFor !== outfit.id;

  // Đo bề ngang hàng để chia đều 4 ô một hàng (ô tối đa 96pt), món thứ 5 trở đi xuống hàng dưới.
  const [rowWidth, setRowWidth] = useState(0);
  const tileSize = rowWidth > 0 ? Math.min(MAX_TILE, Math.floor((rowWidth - spacing.sm * (TILES_PER_ROW - 1)) / TILES_PER_ROW)) : 0;
  // Chưa đo xong (khung hình đầu): tạm chia theo phần trăm để ô không bị bóp về 0.
  const sizeStyle: ViewStyle = tileSize > 0 ? { width: tileSize, height: tileSize } : { width: '22%' };
  const swapAllowed = canSwap && !outfit.isFallback;
  const scoreLabel = outfitScoreLabel(outfit);

  const handleSwap = (category: SlotCategory) => {
    if (swappingSlot) return;
    haptic.light();
    onSwapGarment(category);
  };

  const tileImage = (garment: Garment) => (
    <Animated.View
      key={garment.id}
      entering={animateTile ? FadeIn.duration(220) : undefined}
      // Không dùng `exiting`: khi bộ mới ít món hơn, cả ô cha bị gỡ trong lúc ảnh con đang chạy hiệu ứng
      // thoát, Reanimated để lại ảnh "ma" đè lên vị trí ô cuối ở mọi bộ sau.
      style={{ width: '100%', height: '100%', padding: 4 }}>
      <Image
        source={protectedImageSource(garment.frontProcessedUrl, session?.access_token, 320)}
        style={{ flex: 1 }}
        contentFit="contain"
        transition={160}
      />
    </Animated.View>
  );

  return (
    <View style={{ gap: spacing.sm }}>
      <View
        onLayout={(event) => setRowWidth(Math.round(event.nativeEvent.layout.width))}
        style={{ alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'center' }}>
        {entries.map(({ category, garment }): ReactNode => {
          const label = CATEGORY_NAMES[category];
          if (swapAllowed && category !== 'accessories') {
            const swapping = swappingSlot === category;
            return (
              <PressableScale
                key={category}
                accessibilityRole="button"
                accessibilityLabel={t('Đổi {0}, đang là {1}', label, garment.name)}
                accessibilityHint={t('Chạm để đổi món khác trong tủ đồ')}
                accessibilityState={{ busy: swapping, disabled: Boolean(swappingSlot) }}
                disabled={Boolean(swappingSlot)}
                scaleTo={0.97}
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                onPress={() => handleSwap(category)}
                style={[tileStyle, sizeStyle, { backgroundColor: colors.surface, borderColor: colors.separator }]}>
                {tileImage(garment)}
                {swapping && (
                  <View
                    pointerEvents="none"
                    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, opacity: 0.75 }}>
                    <ActivityIndicator size="small" color={brand.primary as string} />
                  </View>
                )}
              </PressableScale>
            );
          }
          // Ô chỉ để xem: đọc như ảnh có tên, không phải nút bị vô hiệu.
          return (
            <View
              key={`${category}-${garment.id}`}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`${label}: ${garment.name}`}
              style={[tileStyle, sizeStyle, { backgroundColor: colors.surface, borderColor: colors.separator }]}>
              {tileImage(garment)}
            </View>
          );
        })}
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm }}>
          {/* Điểm chỉ hiện khi do bộ máy tính ra; bộ dự phòng có điểm 0 nên không hiện. */}
          {/* Bộ gốc: các món tách từ cùng một ảnh outfit, mặc lại nguyên bộ. */}
          {outfit.isOriginalSet && (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: brand.primary }}>
              <AppText variant="caption" numberOfLines={1} style={{ fontWeight: '700', color: colors.onBrand, fontSize: 12 }}>{t('Bộ gốc')}</AppText>
            </View>
          )}
          {scoreLabel && (
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 2,
                borderRadius: radius.full,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.separator,
              }}>
              <AppText variant="caption" numberOfLines={1} style={{ fontWeight: '700', color: brand.accent, fontSize: 12, fontVariant: ['tabular-nums'] }}>
                {scoreLabel}
              </AppText>
            </View>
          )}
          {outfit.explanation ? (
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: showDetail }}
              accessibilityLabel={showDetail ? t('Ẩn lý do gợi ý') : t('Xem lý do gợi ý')}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              onPress={() => setShowDetail((value) => !value)}>
              <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700', fontSize: 12 }}>
                {showDetail ? t('Thu gọn') : t('Xem thêm')}
              </AppText>
            </Pressable>
          ) : null}
        </View>
        {showDetail && (
          <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(160)}>
            <AppText variant="caption" style={{ color: colors.label, lineHeight: 18 }}>
              {outfit.explanation}
            </AppText>
          </Animated.View>
        )}
      </View>
    </View>
  );
}
