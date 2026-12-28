import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { outfitScoreLabel, type RecommendedOutfit } from '@/services/recommendation';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment } from '@/types/api';
import { t } from '@/i18n';

/** Bộ nhiều món: ảnh chồng sát hơn để đủ chỗ hiện mọi món trong một thẻ. */
const DENSE_FROM = 5;

type OutfitThumbnailsProps = {
  outfits: RecommendedOutfit[];
  selectedIndex: number;
  onSelect: (index: number) => void;
};

export function OutfitThumbnails({ outfits, selectedIndex, onSelect }: OutfitThumbnailsProps) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();

  if (outfits.length <= 1) return null;

  return (
    <View style={{ gap: spacing.xs, paddingTop: spacing.xs }}>
      <AppText variant="caption" style={{ color: colors.secondaryLabel, fontWeight: '700', fontSize: 11, letterSpacing: 0.3 }}>{t('GỢI Ý KHÁC')}</AppText>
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

          // Hiện đủ mọi món như thẻ xem trước, để không tưởng nhầm món bị thiếu (vd. giày) là món "dính" từ bộ khác.
          const dense = garments.length >= DENSE_FROM;

          return (
            <PressableScale
              key={outfit.id + index}
              accessibilityRole="button"
              accessibilityLabel={t('Chọn bộ: {0}', outfit.title)}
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
                maxWidth: dense ? 240 : 210,
              }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                {garments.map((item, gIdx) => (
                  <View
                    key={item.id + gIdx}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: radius.sm,
                      backgroundColor: colors.surface,
                      borderWidth: 1.5,
                      borderColor: colors.surface,
                      marginLeft: gIdx === 0 ? 0 : dense ? -14 : -10,
                      overflow: 'hidden',
                      zIndex: garments.length - gIdx,
                    }}>
                    <Image
                      source={protectedImageSource(item.frontProcessedUrl, session?.access_token, 320)}
                      style={{ flex: 1 }}
                      contentFit="contain"
                    />
                  </View>
                ))}
              </View>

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
                    {outfit.isOriginalSet ? t('Bộ gốc · ') : ''}{outfitScoreLabel(outfit)}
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
