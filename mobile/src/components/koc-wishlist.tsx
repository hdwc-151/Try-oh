import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { ListSkeleton } from '@/components/skeleton';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { fetchWishlist, formatVnd, kocKeys, kocPostHref, openBuyLink, setWishlisted, writeWishlistedToCache } from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { WishlistItem } from '@/types/api';
import { t } from '@/i18n';

/**
 * "Muốn mua" trên trang cá nhân (chỉ mình bạn thấy): sản phẩm đã lưu từ bài KOC, mới nhất trước.
 * Mua mở trang bán; Bỏ lưu xoá khỏi danh sách; sản phẩm ngừng bán hiện "Hết hàng".
 */
export function KocWishlist({ onExplore }: { onExplore?: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const [buyError, setBuyError] = useState<string | null>(null);
  const wishlist = useQuery({ queryKey: kocKeys.wishlist, queryFn: fetchWishlist });
  const remove = useMutation({
    mutationFn: (productId: string) => setWishlisted(productId, false),
    onMutate: async (productId) => {
      await queryClient.cancelQueries({ queryKey: kocKeys.wishlist });
      const previous = queryClient.getQueryData<{ items: WishlistItem[] }>(kocKeys.wishlist);
      if (previous) queryClient.setQueryData(kocKeys.wishlist, { items: previous.items.filter((item) => item.productId !== productId) });
      return { previous };
    },
    onError: (_error, _productId, context) => {
      if (context?.previous) queryClient.setQueryData(kocKeys.wishlist, context.previous);
    },
    onSuccess: (_result, productId) => writeWishlistedToCache(queryClient, productId, false),
    onSettled: () => queryClient.invalidateQueries({ queryKey: kocKeys.wishlist }),
  });

  const buy = async (item: WishlistItem) => {
    haptic.light();
    setBuyError(null);
    try {
      await openBuyLink(item.buyUrl);
    } catch {
      setBuyError(t('Không mở được trang mua. Vui lòng thử lại.'));
    }
  };

  if (wishlist.isPending) return <View accessibilityRole="progressbar" accessibilityLabel={t('Đang tải Muốn mua')} style={{ paddingHorizontal: spacing.md }}><ListSkeleton rows={3}/></View>;
  if (wishlist.isError) return <View style={{ padding: spacing.md, gap: spacing.sm }}>
    <Notice tone="error" text={wishlist.error instanceof Error ? wishlist.error.message : t('Không tải được danh sách Muốn mua.')}/>
    <AppButton title={t('Thử lại')} variant="secondary" onPress={() => void wishlist.refetch()}/>
  </View>;

  const items = wishlist.data.items;
  if (!items.length) return <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg }}>
    <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
      <AppIcon name="heart" size={26} color={brand.accent}/>
    </View>
    <AppText variant="headline" style={{ textAlign: 'center' }}>{t('Chưa có món muốn mua')}</AppText>
    <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Bấm "Lưu" ở món trong bài KOC để để dành ở đây.')}</AppText>
    {onExplore && <AppButton title={t('Xem bài cảm hứng')} variant="secondary" onPress={onExplore} style={{ alignSelf: 'stretch' }}/>}
  </View>;

  return <View style={{ paddingHorizontal: spacing.md, gap: spacing.sm }}>
    <AppText variant="caption">{t('Chỉ mình bạn thấy danh sách này.')}</AppText>
    {buyError && <Notice tone="error" text={buyError} onDismiss={() => setBuyError(null)}/>}
    {remove.error && <Notice tone="error" text={remove.error instanceof Error ? remove.error.message : t('Không bỏ lưu được. Vui lòng thử lại.')}/>}
    <View style={{ borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.surface }}>
      {items.map((item, index) => <Animated.View key={item.productId} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(200)}>
        <WishlistRow
          item={item}
          first={index === 0}
          removing={remove.isPending && remove.variables === item.productId}
          onBuy={() => void buy(item)}
          onRemove={() => { haptic.select(); remove.mutate(item.productId); }}/>
      </Animated.View>)}
    </View>
  </View>;
}

function WishlistRow({ item, first, removing, onBuy, onRemove }: { item: WishlistItem; first: boolean; removing: boolean; onBuy: () => void; onRemove: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const price = formatVnd(item.priceVnd);
  return <View style={{ flexDirection: 'row', gap: spacing.md, padding: spacing.md, borderTopWidth: first ? 0 : 1, borderTopColor: colors.separator, opacity: item.available ? 1 : 0.75 }}>
    <View style={{ width: 64, height: 80, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}>
      {item.imageUrl
        ? <Image source={protectedImageSource(item.imageUrl, session?.access_token, 160)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} accessibilityLabel={item.title}/>
        : <AppIcon name="hanger" size={24} color={colors.secondaryLabel}/>}
    </View>
    <View style={{ flex: 1, gap: spacing.xs }}>
      <AppText variant="body" numberOfLines={2} style={{ fontWeight: '700' }}>{item.title}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexWrap: 'wrap' }}>
        {price && <AppText variant="subhead" style={{ color: colors.label, fontWeight: '600' }}>{price}</AppText>}
        {!item.available && <View style={{ paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.full, backgroundColor: colors.destructiveBackground }}>
          <AppText variant="caption" style={{ color: colors.destructive, fontWeight: '700' }}>{t('Hết hàng')}</AppText>
        </View>}
      </View>
      {item.sourcePostId && <Pressable
        accessibilityRole="link"
        accessibilityLabel={t('Xem bài KOC có {0}', item.title)}
        hitSlop={6}
        onPress={() => router.push(kocPostHref(item.sourcePostId!))}
        style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
        <AppText variant="caption" style={{ color: brand.accent, fontWeight: '700' }}>{t('Xem bài gốc')}</AppText>
      </Pressable>}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {item.available && <PressableScale
          accessibilityRole="link"
          accessibilityLabel={t('Mua {0}', item.title)}
          accessibilityHint={t('Mở trang bán trong trình duyệt')}
          scaleTo={0.95}
          onPress={onBuy}
          style={{ minHeight: 40, minWidth: 76, paddingHorizontal: spacing.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, borderRadius: radius.full, backgroundColor: brand.primary }}>
          <AppIcon name="bag" size={15} color={colors.onBrand}/>
          <AppText variant="subhead" style={{ color: colors.onBrand, fontWeight: '700' }}>{t('Mua')}</AppText>
        </PressableScale>}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={t('Bỏ lưu {0}', item.title)}
          accessibilityState={{ busy: removing, disabled: removing }}
          disabled={removing}
          scaleTo={0.95}
          onPress={onRemove}
          style={{ minHeight: 40, minWidth: 76, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
          {removing ? <ActivityIndicator size="small" color={colors.label}/> : <AppText variant="subhead" style={{ color: colors.label, fontWeight: '700' }}>{t('Bỏ lưu')}</AppText>}
        </PressableScale>
      </View>
    </View>
  </View>;
}
