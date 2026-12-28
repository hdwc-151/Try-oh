import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { protectedImageSource } from '@/services/api-client';
import { setOutfitInspirationCredit } from '@/services/generation-api';
import { haptic } from '@/services/haptics';
import { kocPostHref } from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment, OutfitInspiration, OutfitKocItem } from '@/types/api';
import { resolveOutfitGarments } from '../../../src/shared/wardrobe/outfit-garments';
import { t } from '@/i18n';

const COMPACT_LIMIT = 4;

/**
 * Danh sách đồ đã phối trong một outfit đã tạo, theo thứ tự trên xuống dưới.
 * compact: hàng ảnh nhỏ cho thẻ trong lưới; đầy đủ: ảnh + tên từng món cho màn sửa outfit.
 * `kocItems`: món tạm lấy từ bài KOC khi phối lại (không nằm trong tủ đồ), hiện sau món trong tủ.
 */
export function OutfitGarmentList({ garmentIds, garments, kocItems, accessToken, compact = false }: {
  garmentIds: readonly string[];
  garments: readonly Garment[];
  kocItems?: readonly OutfitKocItem[];
  accessToken?: string;
  compact?: boolean;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const kocList = kocItems ?? [];
  // Tủ đồ chưa tải xong (hoặc lỗi): chưa đối chiếu được, đừng báo nhầm là món đã xoá.
  const canResolve = garmentIds.length > 0 && garments.length > 0;
  if (!canResolve && !kocList.length) return null;
  const { items, missingCount } = canResolve ? resolveOutfitGarments(garmentIds, garments) : { items: [] as Garment[], missingCount: 0 };
  const thumb = (url: string | null | undefined, label: string, size: number) => {
    const source = protectedImageSource(url, accessToken, 320);
    const style = { width: size, height: size, borderRadius: radius.sm, backgroundColor: colors.groupedBackground };
    return source
      ? <Image source={source} accessibilityLabel={label} contentFit="contain" style={style}/>
      : <View accessibilityLabel={label} style={[style, { alignItems: 'center', justifyContent: 'center' }]}><AppIcon name="hanger" size={Math.round(size / 2)} color={colors.secondaryLabel}/></View>;
  };
  const kocName = (item: OutfitKocItem) => item.label || item.title;

  if (compact) {
    const all = [
      ...items.map((garment) => ({ key: garment.id, name: garment.name, url: garment.frontProcessedUrl || garment.frontOriginalUrl })),
      ...kocList.map((item) => ({ key: 'koc-' + item.position, name: kocName(item) + t(' (từ bài KOC)'), url: item.imageUrl })),
    ];
    const shown = all.slice(0, COMPACT_LIMIT);
    const extra = all.length - shown.length;
    return <View accessibilityLabel={t('Đồ đã phối: ') + all.map((item) => item.name).join(', ')} style={{ flexDirection: 'row', gap: 4 }}>
      {shown.map((item) => <View key={item.key}>{thumb(item.url, item.name, 28)}</View>)}
      {extra > 0 && <View style={{ width: 28, height: 28, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}>
        <AppText variant="caption" style={{ fontSize: 11, fontWeight: '700', color: colors.secondaryLabel }}>+{extra}</AppText>
      </View>}
    </View>;
  }

  return <View style={{ gap: spacing.xs }}>
    <AppText variant="caption">{t('Đồ đã phối')}</AppText>
    {items.map((garment) => <View key={garment.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      {thumb(garment.frontProcessedUrl || garment.frontOriginalUrl, garment.name, 40)}
      <AppText variant="body" numberOfLines={1} style={{ flex: 1, color: colors.label }}>{garment.name}</AppText>
    </View>)}
    {kocList.map((item) => <View key={'koc-' + item.position} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      {thumb(item.imageUrl, kocName(item), 40)}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="body" numberOfLines={1} style={{ color: colors.label }}>{kocName(item)}</AppText>
        {item.title && item.title !== item.label && <AppText variant="caption" numberOfLines={1}>{item.title}</AppText>}
      </View>
      <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
        <AppText variant="caption" style={{ fontSize: 11, fontWeight: '700', color: brand.primary }}>{t('Từ bài KOC')}</AppText>
      </View>
    </View>)}
    {missingCount > 0 && <AppText variant="caption" style={{ color: colors.secondaryLabel }}>{missingCount}{' '}{t('món đã xoá khỏi tủ')}</AppText>}
  </View>;
}

/**
 * Dòng "Lấy cảm hứng từ <KOC>" trên bộ đồ được chia sẻ (bình chọn). Chạm để mở bài KOC.
 * compact: nhãn nhỏ phủ trên ô ảnh (màn tạo bình chọn).
 */
export function KocInspirationLink({ postId, kocName, compact = false }: { postId: string; kocName: string; compact?: boolean }) {
  const colors = useColors();
  const brand = useBrandColors();
  const label = t('Lấy cảm hứng từ ') + kocName;
  return <Pressable
    accessibilityRole="link"
    accessibilityLabel={label + t('. Mở bài KOC')}
    hitSlop={compact ? 4 : 8}
    onPress={() => { haptic.select(); router.push(kocPostHref(postId)); }}
    style={({ pressed }) => ({
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'flex-start',
      gap: 4,
      maxWidth: '100%',
      minHeight: compact ? 24 : 32,
      paddingHorizontal: compact ? 6 : 10,
      borderRadius: radius.full,
      backgroundColor: compact ? 'rgba(255,255,255,0.92)' : colors.groupedBackground,
      opacity: pressed ? 0.7 : 1,
    })}>
    <AppIcon name="sparkles" size={compact ? 11 : 14} color={brand.primary}/>
    <AppText variant="caption" numberOfLines={1} style={{ flexShrink: 1, fontSize: compact ? 10 : 12, fontWeight: '700', color: compact ? '#1c1c1e' : brand.primary }}>
      {compact ? kocName : label}
    </AppText>
  </Pressable>;
}

/**
 * Nguồn cảm hứng của bộ đồ đã lưu (chỉ chủ bộ đồ thấy): chip "Cảm hứng: <KOC>" mở bài,
 * và công tắc "Ghi nguồn cảm hứng" (PUT /api/generations/outfits/:id/inspiration).
 * onOpenPost: khi hàng nằm trong bottom sheet (Modal), nơi gọi đóng sheet trước rồi mới mở bài,
 * vì màn mới sẽ nằm dưới Modal đang mở.
 */
export function OutfitInspirationRow({ outfitId, inspiration, onOpenPost }: {
  outfitId: string;
  inspiration: OutfitInspiration;
  onOpenPost?: (postId: string) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const [credit, setCredit] = useState(inspiration.credit);
  const update = useMutation({
    mutationFn: (next: boolean) => setOutfitInspirationCredit(outfitId, next),
    onMutate: (next) => {
      const previous = credit;
      setCredit(next);
      return { previous };
    },
    onError: (_error, _next, context) => { if (context) setCredit(context.previous); },
    onSuccess: (result) => {
      setCredit(result.credit);
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
    },
  });
  const name = inspiration.kocName ?? 'KOC';
  return <View style={{ gap: spacing.xs }}>
    {inspiration.published
      ? <Pressable
          accessibilityRole="link"
          accessibilityLabel={t('Cảm hứng: ') + name + t('. Mở bài KOC')}
          hitSlop={6}
          onPress={() => onOpenPost ? onOpenPost(inspiration.postId) : router.push(kocPostHref(inspiration.postId))}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: colors.groupedBackground, opacity: pressed ? 0.7 : 1 })}>
          <AppIcon name="sparkles" size={14} color={brand.primary}/>
          <AppText variant="caption" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700', color: brand.primary }}>{t('Cảm hứng:')}{' '}{name}</AppText>
        </Pressable>
      : <View style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
          <AppIcon name="sparkles" size={14} color={colors.secondaryLabel}/>
          <AppText variant="caption" numberOfLines={1} style={{ flexShrink: 1, fontWeight: '700' }}>{t('Cảm hứng:')}{' '}{name}</AppText>
        </View>}
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="caption" style={{ fontWeight: '700', color: colors.label }}>{t('Ghi nguồn cảm hứng')}</AppText>
        <AppText variant="caption">
          {!inspiration.published
            ? t('Bài KOC này không còn hiển thị nên tên KOC sẽ không hiện.')
            : credit ? t('Bạn bè thấy tên KOC khi bạn chia sẻ hoặc xin ý kiến bộ này.') : t('Không hiện tên KOC khi chia sẻ.')}
        </AppText>
      </View>
      <Switch
        value={credit}
        disabled={update.isPending}
        onValueChange={(next) => { haptic.select(); update.mutate(next); }}
        accessibilityLabel={t('Ghi nguồn cảm hứng')}
        trackColor={{ true: brand.primary, false: colors.separator }}/>
    </View>
    {update.error && <Notice tone="error" text={update.error instanceof Error ? update.error.message : t('Chưa đổi được. Thử lại nhé.')} onDismiss={() => update.reset()}/>}
  </View>;
}
