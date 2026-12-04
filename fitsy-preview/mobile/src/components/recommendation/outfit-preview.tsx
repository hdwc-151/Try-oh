import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, View, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { outfitScoreLabel, type RecommendedOutfit } from '@/services/recommendation';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Garment } from '@/types/api';

type SlotCategory = 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes';
type TileCategory = SlotCategory | 'accessories';

type OutfitPreviewProps = {
  outfit: RecommendedOutfit;
  onSwapGarment: (slotCategory: SlotCategory) => void;
  canSwap?: boolean;
  /** Mở lại màn đã có dữ liệu: không chạy hiệu ứng hiện ảnh lần đầu (đổi món sau đó vẫn có hiệu ứng). */
  skipInitialAnimation?: boolean;
};

const CATEGORY_NAMES: Record<TileCategory, string> = {
  tops: 'áo',
  onepiece: 'đồ một mảnh',
  bottoms: 'quần/váy',
  outerwear: 'áo khoác',
  shoes: 'giày',
  accessories: 'phụ kiện',
};

/** Một hàng tối đa 4 ô để vừa màn 320pt; món còn lại hiện dạng "+N món". */
const MAX_TILES = 4;

const tileStyle: ViewStyle = {
  flex: 1,
  maxWidth: 96,
  minHeight: 44,
  aspectRatio: 1,
  borderRadius: radius.md,
  borderCurve: 'continuous',
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.separator,
  overflow: 'hidden',
  alignItems: 'center',
  justifyContent: 'center',
};

export function OutfitPreview({ outfit, onSwapGarment, canSwap = true, skipInitialAnimation = false }: OutfitPreviewProps) {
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

  const visible = entries.slice(0, MAX_TILES);
  const hiddenCount = entries.length - visible.length;
  const swapAllowed = canSwap && !outfit.isFallback;
  const scoreLabel = outfitScoreLabel(outfit);

  const handleSwap = (category: SlotCategory) => {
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
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center' }}>
        {visible.map(({ category, garment }): ReactNode => {
          const label = CATEGORY_NAMES[category];
          if (swapAllowed && category !== 'accessories') {
            return (
              <PressableScale
                key={category}
                accessibilityRole="button"
                accessibilityLabel={`Đổi ${label}, đang là ${garment.name}`}
                accessibilityHint="Chạm để đổi món khác trong tủ đồ"
                scaleTo={0.97}
                hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                onPress={() => handleSwap(category)}
                style={tileStyle}>
                {tileImage(garment)}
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
              style={tileStyle}>
              {tileImage(garment)}
            </View>
          );
        })}
      </View>

      <View style={{ gap: 4 }}>
        <AppText variant="headline" numberOfLines={1} style={{ fontSize: 16 }}>
          {outfit.title}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm }}>
          {/* Điểm chỉ hiện khi do bộ máy tính ra; bộ dự phòng có điểm 0 nên không hiện. */}
          {/* Bộ gốc: các món tách từ cùng một ảnh outfit, mặc lại nguyên bộ. */}
          {outfit.isOriginalSet && (
            <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: brand.primary }}>
              <AppText variant="caption" numberOfLines={1} style={{ fontWeight: '700', color: colors.onBrand, fontSize: 12 }}>
                Bộ gốc
              </AppText>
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
              accessibilityLabel={showDetail ? 'Ẩn lý do gợi ý' : 'Xem lý do gợi ý'}
              hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
              onPress={() => setShowDetail((value) => !value)}>
              <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700', fontSize: 12 }}>
                {showDetail ? 'Thu gọn' : 'Xem thêm'}
              </AppText>
            </Pressable>
          ) : null}
          {hiddenCount > 0 && (
            <AppText variant="caption" style={{ color: colors.secondaryLabel, fontSize: 12 }}>
              +{hiddenCount} món
            </AppText>
          )}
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
