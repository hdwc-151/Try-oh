import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Stack, router, type Href } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { KocItemReportSheet, type KocReportTarget } from '@/components/koc-item-report-sheet';
import { CommissionBadge, KocOwnerLink, KocTagPills, SimilarBadge } from '@/components/koc-ui';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useSheetItem } from '@/hooks/use-sheet-item';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import {
  fetchKocPost,
  formatVnd,
  kocKeys,
  openBuyLink,
  setKocPostSaved,
  setWishlisted,
  writeReportedToCache,
  writeSavedToCache,
  writeWishlistedToCache,
  type InspirationFilters,
} from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { KocFeedItem, KocFeedPost, KocReportResult } from '@/types/api';
import { t } from '@/i18n';

type Message = { tone: 'success' | 'error' | 'info'; text: string };

const leave = () => {
  if (router.canGoBack()) router.back();
  else router.navigate('/(tabs)/friends' as Href);
};

/**
 * Chi tiết bài KOC: ảnh, chữ, thẻ, các món kèm sản phẩm (Lưu vào "Muốn mua", Mua, báo sai),
 * "Lưu bài" và "Phối lại" (mở phòng thử với các món của bài, không thêm vào tủ đồ).
 * Chủ bài không thấy nút lưu và nút báo.
 */
export function KocPostDetail({ id }: { id: string }) {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<Message | null>(null);
  // Lượt báo vừa rồi làm bài tạm ẩn: máy chủ không còn cho lưu / phối lại bài này.
  const [hidden, setHidden] = useState(false);
  const reportSheet = useSheetItem<KocReportTarget>();
  const post = useQuery({ queryKey: kocKeys.post(id), queryFn: () => fetchKocPost(id), enabled: id.length > 0 });

  const save = useMutation({
    mutationFn: (saved: boolean) => setKocPostSaved(id, saved),
    onMutate: (saved) => writeSavedToCache(queryClient, id, saved),
    onError: (_error, saved) => {
      writeSavedToCache(queryClient, id, !saved);
      setMessage({ tone: 'error', text: saved ? t('Không lưu được bài. Vui lòng thử lại.') : t('Không bỏ lưu được bài. Vui lòng thử lại.') });
    },
    // Danh sách "Đã lưu" cần tải lại; các danh sách khác đã được sửa tại chỗ.
    onSettled: () => queryClient.invalidateQueries({ queryKey: kocKeys.inspirationAll, predicate: (query) => (query.queryKey[1] as InspirationFilters | undefined)?.scope === 'saved' }),
  });
  // Mỗi món một trạng thái chờ: isPending/variables của mutation chỉ phản ánh lượt gọi cuối, nên bấm nhiều món
  // liên tiếp làm món trước mất trạng thái chờ và có thể gửi 2 request trái chiều cho cùng một món.
  const [wishlistPending, setWishlistPending] = useState<ReadonlySet<string>>(() => new Set());
  const markWishlistPending = (productId: string, pending: boolean) => setWishlistPending((current) => {
    const next = new Set(current);
    if (pending) next.add(productId); else next.delete(productId);
    return next;
  });
  const wishlist = useMutation({
    mutationFn: ({ productId, wishlisted }: { productId: string; wishlisted: boolean }) => setWishlisted(productId, wishlisted, id),
    onMutate: ({ productId, wishlisted }) => {
      markWishlistPending(productId, true);
      writeWishlistedToCache(queryClient, productId, wishlisted);
    },
    onError: (error, { productId, wishlisted }) => {
      writeWishlistedToCache(queryClient, productId, !wishlisted);
      setMessage({ tone: 'error', text: error instanceof Error ? error.message : t('Không cập nhật được "Muốn mua".') });
    },
    onSettled: (_data, _error, { productId }) => {
      markWishlistPending(productId, false);
      return queryClient.invalidateQueries({ queryKey: kocKeys.wishlist });
    },
  });
  const toggleWishlist = (productId: string, wishlisted: boolean) => {
    if (wishlistPending.has(productId)) return;
    wishlist.mutate({ productId, wishlisted });
  };

  if (post.error) {
    const gone = post.error instanceof ApiError && (post.error.status === 404 || post.error.status === 403);
    return <>
      <Stack.Screen options={{ title: t('Bài KOC') }}/>
      {gone
        ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.background }}>
            <View style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
              <AppIcon name="sparkles" size={28} color={brand.accent}/>
            </View>
            <AppText variant="headline" style={{ textAlign: 'center' }}>{t('Bài không còn hiển thị')}</AppText>
            <AppText variant="subhead" style={{ textAlign: 'center', maxWidth: 320 }}>{t('Bài có thể đã bị gỡ hoặc đang được kiểm tra lại.')}</AppText>
            <AppButton title={t('Quay lại')} variant="secondary" onPress={leave} style={{ alignSelf: 'stretch', maxWidth: 320, width: '100%' }}/>
          </View>
        : <ScreenError message={post.error instanceof Error ? post.error.message : t('Không tải được bài.')} onRetry={() => void post.refetch()}/>}
    </>;
  }
  if (!post.data) return <>
    <Stack.Screen options={{ title: t('Bài KOC') }}/>
    <ScreenLoading variant="cards" label={t('Đang tải bài…')}/>
  </>;

  const data = post.data;
  const remixable = data.items.filter((item) => item.product?.imageUrl);
  const remix = () => {
    haptic.light();
    router.navigate({ pathname: '/(tabs)/home', params: { kocPostId: data.id } } as Href);
  };
  const buy = async (item: KocFeedItem) => {
    if (!item.product) return;
    haptic.light();
    try {
      await openBuyLink(item.product.buyUrl);
    } catch {
      setMessage({ tone: 'error', text: t('Không mở được trang mua. Vui lòng thử lại.') });
    }
  };
  const onReported = (target: KocReportTarget, result: KocReportResult) => {
    writeReportedToCache(queryClient, target.postId, target.position);
    reportSheet.hide();
    setMessage({ tone: 'success', text: result.hidden ? t('Cảm ơn bạn, Fitsy sẽ kiểm tra. Bài đã tạm ẩn để duyệt lại.') : t('Cảm ơn bạn, Fitsy sẽ kiểm tra.') });
    if (result.hidden) {
      setHidden(true);
      void queryClient.invalidateQueries({ queryKey: kocKeys.inspirationAll });
    }
  };

  return <View style={{ flex: 1, backgroundColor: colors.background }}>
    <Stack.Screen options={{ title: t('Bài KOC') }}/>
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: spacing.xl, gap: spacing.md }}
      refreshControl={<RefreshControl refreshing={post.isRefetching} onRefresh={() => void post.refetch()} tintColor={brand.primary as string}/>}>
      <ImageCarousel post={data}/>
      <View style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>
        <KocOwnerLink owner={data.owner}/>
        {data.title ? <AppText variant="title" style={{ fontSize: 22 }}>{data.title}</AppText> : null}
        {data.caption ? <AppText variant="body" selectable>{data.caption}</AppText> : null}
        <KocTagPills tags={[...data.styleTags, ...data.occasionTags]}/>
        {(data.hasCommission || data.affiliateDisclosed) && <View style={{ gap: spacing.xs, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface }}>
          <CommissionBadge/>
          <AppText variant="subhead">{t('KOC nhận hoa hồng khi bạn mua qua liên kết trong bài.')}</AppText>
        </View>}
        {data.isOwner && <Notice tone="info" text={t('Đây là bài của bạn. Người xem có thể lưu món, mở liên kết mua và báo nếu sản phẩm không đúng.')}/>}

        <AppText variant="headline" accessibilityRole="header">{t('Món trong bài ·')}{' '}{data.items.length}</AppText>
        {data.items.length === 0
          ? <AppText variant="subhead">{t('Bài chưa gắn món nào.')}</AppText>
          : <View style={{ borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.surface }}>
              {data.items.map((item, index) => <ItemRow
                key={item.position}
                item={item}
                first={index === 0}
                showImageIndex={data.imageCount > 1}
                isOwner={data.isOwner}
                locked={hidden}
                wishlistBusy={Boolean(item.product && wishlistPending.has(item.product.id))}
                onToggleWishlist={() => item.product && toggleWishlist(item.product.id, !item.product.wishlisted)}
                onBuy={() => void buy(item)}
                onReport={() => reportSheet.show({ postId: data.id, position: item.position, label: item.label })}
              />)}
            </View>}
      </View>
    </ScrollView>

    {/* Thông báo đặt cạnh thanh nút để vẫn thấy được sau khi cuộn xuống báo một món. */}
    {(message || hidden) && <View style={{ gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm, backgroundColor: colors.background }}>
      {message && <Notice tone={message.tone} text={message.text} onDismiss={() => setMessage(null)} autoHideMs={message.tone === 'error' ? undefined : 4000}/>}
      {hidden && <Notice tone="info" text={t('Bài đang tạm ẩn để Fitsy kiểm tra lại, nên chưa lưu hay phối lại được.')}/>}
    </View>}
    <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.md), borderTopWidth: 1, borderTopColor: colors.separator, backgroundColor: colors.background }}>
      {!data.isOwner && <AppButton
        title={data.saved ? t('Đã lưu bài') : t('Lưu bài')}
        icon={data.saved ? 'heartFill' : 'heart'}
        variant="secondary"
        loading={save.isPending}
        disabled={hidden || save.isPending}
        onPress={() => save.mutate(!data.saved)}
        style={{ flex: 1 }}/>}
      <AppButton
        title={t('Phối lại')}
        icon="sparkles"
        disabled={hidden || remixable.length === 0}
        onPress={remix}
        style={{ flex: 1.3 }}/>
    </View>
    {remixable.length === 0 && data.items.length > 0 && <AppText variant="caption" style={{ textAlign: 'center', paddingBottom: insets.bottom, backgroundColor: colors.background }}>{t('Các món trong bài đang tạm hết hàng nên chưa phối lại được.')}</AppText>}

    <KocItemReportSheet
      target={reportSheet.item}
      visible={reportSheet.visible}
      onClose={reportSheet.hide}
      onClosed={reportSheet.clear}
      onReported={onReported}/>
  </View>;
}

function ImageCarousel({ post }: { post: KocFeedPost }) {
  const colors = useColors();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const height = Math.round(width * 5 / 4);
  const images = post.imageUrls.length ? post.imageUrls : [post.coverUrl];
  const onEnd = (event: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.round(event.nativeEvent.contentOffset.x / Math.max(width, 1)));
  return <View>
    <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={onEnd} accessibilityLabel={t('Ảnh của bài, {0} ảnh', images.length)}>
      {images.map((uri, position) => <PressableScale
        key={uri + position}
        accessibilityRole="imagebutton"
        accessibilityLabel={t('Ảnh {0} trên {1}. Chạm để phóng to', position + 1, images.length)}
        scaleTo={0.99}
        onPress={() => router.push({ pathname: '/image-viewer', params: { uri, title: post.title || t('Bài KOC') } })}
        style={{ width, height, backgroundColor: colors.groupedBackground }}>
        <Image source={protectedImageSource(uri, session?.access_token)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={180}/>
      </PressableScale>)}
    </ScrollView>
    {images.length > 1 && <View pointerEvents="none" style={{ position: 'absolute', right: spacing.md, bottom: spacing.md, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.full, backgroundColor: 'rgba(20, 26, 60, 0.6)' }}>
      <AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700' }}>{index + 1}/{images.length}</AppText>
    </View>}
  </View>;
}

function ItemRow({ item, first, showImageIndex, isOwner, locked, wishlistBusy, onToggleWishlist, onBuy, onReport }: {
  item: KocFeedItem;
  first: boolean;
  showImageIndex: boolean;
  isOwner: boolean;
  /** Bài vừa tạm ẩn: khoá lưu món và báo món. */
  locked: boolean;
  wishlistBusy: boolean;
  onToggleWishlist: () => void;
  onBuy: () => void;
  onReport: () => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const product = item.product;
  const price = product ? formatVnd(product.priceVnd) : null;
  return <View style={{ gap: spacing.sm, padding: spacing.md, borderTopWidth: first ? 0 : 1, borderTopColor: colors.separator }}>
    <View style={{ flexDirection: 'row', gap: spacing.md }}>
      <View style={{ width: 72, height: 90, borderRadius: radius.md, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}>
        {product?.imageUrl
          ? <Image source={protectedImageSource(product.imageUrl, session?.access_token, 160)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} accessibilityLabel={product.title}/>
          : <AppIcon name="hanger" size={26} color={colors.secondaryLabel}/>}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <AppText variant="headline" style={{ fontSize: 16 }} numberOfLines={2}>{item.label}</AppText>
        {product
          ? <AppText variant="subhead" numberOfLines={2}>{product.title}</AppText>
          : <AppText variant="subhead">{t('Sản phẩm tạm ngưng bán')}</AppText>}
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs }}>
          {price && <AppText variant="body" style={{ fontWeight: '700' }}>{price}</AppText>}
          {showImageIndex && <AppText variant="caption">{t('· Ảnh')}{' '}{item.imageIndex + 1}</AppText>}
        </View>
        {item.matchLevel === 'similar' && <SimilarBadge/>}
      </View>
    </View>
    {product && <View style={{ flexDirection: 'row', gap: spacing.sm }}>
      {!isOwner && <PressableScale
        accessibilityRole="button"
        accessibilityLabel={product.wishlisted ? t('Bỏ lưu {0} khỏi Muốn mua', product.title) : t('Lưu {0} vào Muốn mua', product.title)}
        accessibilityState={{ selected: product.wishlisted, busy: wishlistBusy, disabled: wishlistBusy || locked }}
        disabled={wishlistBusy || locked}
        scaleTo={0.95}
        onPress={() => { haptic.select(); onToggleWishlist(); }}
        style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: radius.full, borderWidth: 1, borderColor: product.wishlisted ? brand.accent : colors.separator, backgroundColor: product.wishlisted ? brand.secondary : colors.surface, opacity: locked ? 0.5 : 1 }}>
        {wishlistBusy
          ? <ActivityIndicator size="small" color={brand.accent}/>
          : <AppIcon name={product.wishlisted ? 'heartFill' : 'heart'} size={17} color={product.wishlisted ? brand.accent : colors.label}/>}
        <AppText variant="subhead" style={{ fontWeight: '700', color: product.wishlisted ? brand.accent : colors.label }}>{product.wishlisted ? t('Đã lưu') : t('Lưu')}</AppText>
      </PressableScale>}
      <PressableScale
        accessibilityRole="link"
        accessibilityLabel={t('Mua {0}', product.title)}
        accessibilityHint={t('Mở trang bán trong trình duyệt')}
        scaleTo={0.95}
        onPress={onBuy}
        style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: radius.full, backgroundColor: brand.primary }}>
        <AppIcon name="bag" size={17} color={colors.onBrand}/>
        <AppText variant="subhead" style={{ fontWeight: '700', color: colors.onBrand }}>{t('Mua')}</AppText>
      </PressableScale>
    </View>}
    {!isOwner && <Pressable
      accessibilityRole="button"
      accessibilityLabel={item.reportedByMe ? t('Bạn đã báo món này') : t('Báo sản phẩm không đúng: {0}', item.label)}
      accessibilityState={{ disabled: item.reportedByMe || locked }}
      disabled={item.reportedByMe || locked}
      hitSlop={4}
      onPress={() => { haptic.select(); onReport(); }}
      style={{ alignSelf: 'flex-start', minHeight: 36, justifyContent: 'center' }}>
      <AppText variant="caption" style={{ fontWeight: '600', textDecorationLine: item.reportedByMe ? 'none' : 'underline' }}>
        {item.reportedByMe ? t('Bạn đã báo món này') : t('Báo sản phẩm không đúng')}
      </AppText>
    </Pressable>}
  </View>;
}
