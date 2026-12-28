import { useInfiniteQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { CommissionBadge, KocChipRow, KocOwnerLink, type ChipOption } from '@/components/koc-ui';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { SkeletonBlock } from '@/components/skeleton';
import { useIsKoc } from '@/hooks/use-account-role';
import { useFeature } from '@/hooks/use-feature-flags';
import { useAuth } from '@/providers/auth-provider';
import { useChromeScroll } from '@/providers/chrome-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { fetchInspiration, kocKeys, kocPostHref, type InspirationFilters, type InspirationScope } from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { KOC_OCCASION_TAGS, KOC_STYLE_TAGS, type KocFeedCard } from '@/types/api';
import { t } from '@/i18n';

const STYLE_OPTIONS: ChipOption<string>[] = KOC_STYLE_TAGS.map((tag) => ({ value: tag.id, label: tag.label }));
const OCCASION_OPTIONS: ChipOption<string>[] = KOC_OCCASION_TAGS.map((tag) => ({ value: tag.id, label: tag.label }));

/** Số trang rỗng liên tiếp (kèm cursor) tối đa được tự tải tiếp, tránh vòng lặp vô hạn nếu máy chủ trả sai. */
const MAX_EMPTY_PAGES = 5;

const toggle = (list: string[], value: string) => list.includes(value) ? list.filter((item) => item !== value) : [...list, value];

/**
 * Bảng tin "Cảm hứng" trong tab Khám phá: bài đã duyệt của mọi KOC, mới nhất trước.
 * Lọc "Tất cả / Đang theo dõi / Đã lưu" và theo phong cách, dịp; cuộn tới cuối tự tải thêm.
 * Không có bình luận, số người theo dõi hay xếp hạng. `header` (công tắc Bạn bè | Cảm hứng) nằm đầu danh sách.
 */
export function InspirationFeed({ header }: { header: ReactElement }) {
  const colors = useColors();
  const brand = useBrandColors();
  const onChromeScroll = useChromeScroll();
  // KOC không theo dõi ai nên không có lọc "Đang theo dõi".
  const isKoc = useIsKoc();
  const followOn = useFeature('follow');
  const [scope, setScope] = useState<InspirationScope>('all');
  const [styles, setStyles] = useState<string[]>([]);
  const [occasions, setOccasions] = useState<string[]>([]);
  const effectiveScope: InspirationScope = (isKoc || !followOn) && scope === 'following' ? 'all' : scope;
  const filters: InspirationFilters = useMemo(() => ({ scope: effectiveScope, styles, occasions }), [effectiveScope, styles, occasions]);

  const feed = useInfiniteQuery({
    queryKey: kocKeys.inspiration(filters),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => fetchInspiration(filters, pageParam),
    getNextPageParam: (page) => page.nextCursor,
  });
  const cards = useMemo(() => {
    const seen = new Set<string>();
    return (feed.data?.pages.flatMap((page) => page.items) ?? []).filter((card) => !seen.has(card.id) && Boolean(seen.add(card.id)));
  }, [feed.data?.pages]);

  // Trang rỗng nhưng còn cursor (bài bị ẩn/chặn hết trong trang): danh sách không dài thêm nên onEndReached
  // không chạy lại; tự tải trang sau, tối đa MAX_EMPTY_PAGES trang rỗng liên tiếp.
  const pages = feed.data?.pages;
  const trailingEmpty = useMemo(() => {
    let count = 0;
    for (let index = (pages?.length ?? 0) - 1; index >= 0 && !pages![index]!.items.length; index -= 1) count += 1;
    return count;
  }, [pages]);
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = feed;
  useEffect(() => {
    if (trailingEmpty > 0 && trailingEmpty < MAX_EMPTY_PAGES && hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [trailingEmpty, hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage]);

  const scopeOptions: ChipOption<InspirationScope>[] = [
    { value: 'all', label: t('Tất cả') },
    ...(isKoc || !followOn ? [] : [{ value: 'following' as const, label: t('Đang theo dõi') }]),
    { value: 'saved', label: t('Đã lưu') },
  ];
  const hasTagFilter = styles.length > 0 || occasions.length > 0;
  const clearTags = () => { setStyles([]); setOccasions([]); };

  const loadMore = () => {
    if (feed.hasNextPage && !feed.isFetchingNextPage && !feed.isFetchNextPageError) void feed.fetchNextPage();
  };

  const empty = feed.isPending
    ? <FeedSkeleton/>
    : feed.isError
      ? <View style={{ padding: spacing.md, gap: spacing.sm }}>
          <Notice tone="error" text={feed.error instanceof Error ? feed.error.message : t('Không tải được bài cảm hứng.')}/>
          <AppButton title={t('Thử lại')} variant="secondary" onPress={() => void feed.refetch()}/>
        </View>
      : <EmptyState scope={effectiveScope} filtered={hasTagFilter} onClear={clearTags}/>;

  return <FlatList
    data={feed.isError && !cards.length ? [] : cards}
    keyExtractor={(card) => card.id}
    renderItem={({ item }) => <InspirationCard card={item}/>}
    contentInsetAdjustmentBehavior="automatic"
    scrollEventThrottle={16}
    onScroll={onChromeScroll}
    style={{ backgroundColor: colors.background }}
    contentContainerStyle={{ paddingBottom: spacing.xxl, gap: spacing.lg, flexGrow: 1 }}
    onEndReachedThreshold={0.6}
    onEndReached={loadMore}
    refreshControl={<RefreshControl refreshing={feed.isRefetching && !feed.isFetchingNextPage} onRefresh={() => void feed.refetch()} tintColor={brand.primary as string}/>}
    ListHeaderComponent={<View style={{ gap: spacing.sm }}>
      {header}
      <KocChipRow label={t('Lọc bài')} options={scopeOptions} selected={[effectiveScope]} onPress={setScope}/>
      <KocChipRow label={t('Phong cách')} options={STYLE_OPTIONS} selected={styles} onPress={(value) => setStyles((list) => toggle(list, value))}/>
      <KocChipRow label={t('Dịp')} options={OCCASION_OPTIONS} selected={occasions} onPress={(value) => setOccasions((list) => toggle(list, value))}/>
    </View>}
    ListEmptyComponent={empty}
    ListFooterComponent={feed.isFetchingNextPage
      ? <ActivityIndicator accessibilityLabel={t('Đang tải thêm bài')} style={{ marginVertical: spacing.md }} color={brand.primary as string}/>
      : feed.isFetchNextPageError
        ? <View style={{ paddingHorizontal: spacing.md, gap: spacing.sm }}>
            <Notice tone="error" text={t('Không tải thêm được bài. Kiểm tra mạng rồi thử lại.')}/>
            <AppButton title={t('Tải thêm')} variant="secondary" onPress={() => void feed.fetchNextPage()}/>
          </View>
        : hasNextPage && trailingEmpty >= MAX_EMPTY_PAGES
          ? <View style={{ paddingHorizontal: spacing.md }}>
              <AppButton title={t('Tải thêm')} variant="secondary" onPress={() => void feed.fetchNextPage()}/>
            </View>
          : undefined}
  />;
}

function InspirationCard({ card }: { card: KocFeedCard }) {
  const colors = useColors();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const imageWidth = width - spacing.md * 2;
  const open = () => { haptic.select(); router.push(kocPostHref(card.id)); };
  return <Animated.View entering={FadeIn.duration(220)} style={{ paddingHorizontal: spacing.md }}>
    <View style={{ borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.surface }}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t('{0}, của {1}, {2} món{3}{4}', card.title || t('Bài KOC'), card.owner.name, card.itemCount, card.hasCommission ? t(', có hoa hồng') : '', card.saved ? t(', đã lưu') : '')}
        accessibilityHint={t('Mở bài để xem món và phối lại')}
        scaleTo={0.98}
        onPress={open}>
        <View style={{ width: imageWidth, height: Math.round(imageWidth * 5 / 4), backgroundColor: colors.groupedBackground }}>
          <Image source={protectedImageSource(card.coverUrl, session?.access_token, 640)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={180} recyclingKey={card.id}/>
          {card.imageCount > 1 && <View pointerEvents="none" style={{ position: 'absolute', top: spacing.sm, right: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.full, backgroundColor: 'rgba(20, 26, 60, 0.6)' }}>
            <AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700' }}>{card.imageCount}{' '}{t('ảnh')}</AppText>
          </View>}
        </View>
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.xs }}>
          {card.title ? <AppText variant="headline" numberOfLines={2}>{card.title}</AppText> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <AppIcon name="bag" size={14} color={colors.secondaryLabel}/>
              <AppText variant="caption" style={{ fontWeight: '600' }}>{card.itemCount}{' '}{t('món')}</AppText>
            </View>
            {card.hasCommission && <CommissionBadge/>}
            {card.saved && <AppText variant="caption" style={{ fontWeight: '600' }}>{t('· Đã lưu')}</AppText>}
          </View>
        </View>
      </PressableScale>
      <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
        <KocOwnerLink owner={card.owner} size={32}/>
      </View>
    </View>
  </Animated.View>;
}

function EmptyState({ scope, filtered, onClear }: { scope: InspirationScope; filtered: boolean; onClear: () => void }) {
  const brand = useBrandColors();
  const copy = filtered
    ? { title: t('Không có bài phù hợp'), text: t('Thử bỏ bớt phong cách hoặc dịp đang chọn.') }
    : scope === 'saved'
      ? { title: t('Bạn chưa lưu bài nào'), text: t('Bấm "Lưu bài" ở một bài để xem lại sau.') }
      : scope === 'following'
        ? { title: t('Chưa có bài từ KOC bạn theo dõi'), text: t('Theo dõi thêm KOC hoặc xem tất cả bài cảm hứng.') }
        : { title: t('Chưa có bài cảm hứng'), text: t('Bài của KOC sẽ hiện ở đây sau khi được duyệt.') };
  return <Animated.View entering={FadeIn.duration(200)} style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg }}>
    <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
      <AppIcon name="sparkles" size={26} color={brand.accent}/>
    </View>
    <AppText variant="headline" style={{ textAlign: 'center' }}>{copy.title}</AppText>
    <AppText variant="subhead" style={{ textAlign: 'center' }}>{copy.text}</AppText>
    {filtered && <AppButton title={t('Bỏ lọc')} variant="secondary" onPress={onClear} style={{ alignSelf: 'stretch' }}/>}
  </Animated.View>;
}

function FeedSkeleton() {
  return <View accessibilityRole="progressbar" accessibilityLabel={t('Đang tải bài cảm hứng')} style={{ paddingHorizontal: spacing.md, gap: spacing.lg }}>
    {[0, 1].map((index) => <View key={index} style={{ gap: spacing.sm }}>
      <SkeletonBlock height={360} rounded={radius.xl}/>
      <SkeletonBlock width="60%" height={16}/>
      <SkeletonBlock width="35%" height={12}/>
    </View>)}
  </View>;
}
