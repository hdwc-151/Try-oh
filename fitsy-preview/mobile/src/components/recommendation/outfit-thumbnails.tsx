import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { outfitScoreLabel, type RecommendedOutfit } from '@/services/recommendation';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Garment } from '@/types/api';

const MAX_THUMBS = 4;

type OutfitThumbnailsProps = {
  outfits: RecommendedOutfit[];
  selectedIndex: number;
  onSelect: (index: number) => void;
};

export function OutfitThumbnails({ outfits, selectedIndex, onSelect }: OutfitThumbnailsProps) {
  const brand = useBrandColors();
  const { session } = useAuth();

  // Ẩn khi chỉ có 1 bộ
  if (outfits.length <= 1) return null;

  return (
    <View style={{ gap: spacing.xs, paddingTop: spacing.xs }}>
      <AppText variant="caption" style={{ color: colors.secondaryLabel, fontWeight: '700', fontSize: 11, letterSpacing: 0.3 }}>
        GỢI Ý KHÁC
      </AppText>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
        {outfits.map((outfit, index) => {
          const isSelected = index === selectedIndex;
          const garments: Garment[] = [
            outfit.slots.tops,
            outfit.slots.onepiece,
            outfit.slots.bottoms,
            outfit.slots.outerwear,
            outfit.slots.shoes,
            ...(outfit.slots.accessories ?? []),
          ].filter((g): g is Garment => Boolean(g));

          // Hiện đủ món như thẻ xem trước (tối đa 4, còn lại "+N"), để không tưởng nhầm món bị thiếu
          // (vd. giày) là món "dính" từ bộ khác.
          const previewGarments = garments.slice(0, MAX_THUMBS);
          const extraCount = garments.length - previewGarments.length;

          return (
            <PressableScale
              key={outfit.id + index}
              accessibilityRole="button"
              accessibilityLabel={`Chọn bộ: ${outfit.title}`}
              accessibilityState={{ selected: isSelected }}
              scaleTo={0.97}
              hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              onPress={() => {
                if (!isSelected) {
                  haptic.select();
                  onSelect(index);
                }
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: spacing.xs,
                minHeight: 46,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: radius.lg,
                backgroundColor: isSelected ? brand.secondary : colors.surface,
                borderWidth: isSelected ? 1.5 : 1,
                borderColor: isSelected ? brand.accent : colors.separator,
                maxWidth: 210,
              }}>
              {/* Ảnh thu nhỏ xếp chồng */}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {previewGarments.map((item, gIdx) => (
                  <View
                    key={item.id + gIdx}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      borderWidth: 1.5,
                      borderColor: colors.surface,
                      marginLeft: gIdx === 0 ? 0 : -10,
                      overflow: 'hidden',
                      zIndex: MAX_THUMBS - gIdx,
                    }}>
                    <Image
                      source={protectedImageSource(item.frontProcessedUrl, session?.access_token, 160)}
                      style={{ flex: 1 }}
                      contentFit="contain"
                    />
                  </View>
                ))}
                {extraCount > 0 && (
                  <View style={{ height: 28, minWidth: 28, marginLeft: -6, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: brand.primary }}>
                    <AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700', fontSize: 10 }}>+{extraCount}</AppText>
                  </View>
                )}
              </View>

              {/* Tiêu đề ngắn / tên bộ */}
              <View style={{ flex: 1, gap: 1 }}>
                <AppText
                  variant="caption"
                  numberOfLines={1}
                  style={{
                    fontWeight: isSelected ? '700' : '500',
                    color: isSelected ? brand.primary : colors.label,
                    fontSize: 12,
                  }}>
                  {outfit.title}
                </AppText>
                {outfitScoreLabel(outfit) && (
                  <AppText variant="caption" numberOfLines={1} style={{ color: colors.secondaryLabel, fontSize: 10 }}>
                    {outfit.isOriginalSet ? 'Bộ gốc · ' : ''}{outfitScoreLabel(outfit)}
                  </AppText>
                )}
              </View>
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}
