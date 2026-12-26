import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { AppButton } from '@/components/app-button';
import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { GuideScope, GuideTarget } from '@/components/guide/guide-target';
import { Notice } from '@/components/notice';
import { KocInspirationLink } from '@/components/outfit-garment-list';
import { AudiencePicker, audienceBody, audienceCount, type AudienceValue } from '@/components/poll-audience';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useIsKoc } from '@/hooks/use-account-role';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { startPublishing } from '@/services/publish-queue';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { PageResponse, SavedOutfit, SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';

/** Tối đa 1 ngày. Không chọn thì máy chủ dùng mặc định 1 ngày. */
const DURATIONS = [1, 2, 3, 6, 12, 24] as const;
const durationLabel = (hours: number) => hours === 24 ? t('1 ngày') : hours + t(' giờ');

// Máy chủ không còn nhận 'Công khai' (server/social/poll-audience.ts); web cũng đã bỏ lựa chọn này.

const QUICK_QUESTIONS = [
  t('Mình nên chọn bộ nào?'),
  t('Đi tiệc tối nay mặc gì?'),
  t('Đi làm thứ Hai'),
  t('Hẹn hò cuối tuần'),
  t('Đi cà phê chụp ảnh'),
  t('Đi du lịch Đà Lạt'),
];

const MAX_OPTIONS = 3;
/** Số outfit mỗi trang (máy chủ cho tối đa 100). */
const OUTFIT_PAGE_SIZE = 60;
/** Số outfit hiện lúc đầu (3 hàng) và mỗi lần bấm Xem thêm, để các bước dưới không bị đẩy ra xa. */
const VISIBLE_STEP = 9;

/** Tạo bình chọn từ 2–3 outfit đã lưu, gửi cho bạn bè quẹt chọn giúp. */
export default function PollCreateRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  // L27: tải theo trang để chọn được cả outfit cũ hơn 100 bộ mới nhất.
  const outfits = useInfiniteQuery({
    queryKey: ['saved-outfits', 'poll', 'pages'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?limit=' + OUTFIT_PAGE_SIZE + '&offset=' + pageParam),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
  });
  const outfitItems = useMemo(() => {
    const seen = new Set<string>();
    return (outfits.data?.pages.flatMap((page) => page.items) ?? []).filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
  }, [outfits.data?.pages]);
  const [query, setQuery] = useState('');
  const [visible, setVisible] = useState(VISIBLE_STEP);
  const queryText = query.trim();
  const debounced = useDebouncedValue(queryText);
  const search = useQuery({
    queryKey: ['saved-outfits', 'poll', 'search', session?.user.id, debounced],
    enabled: Boolean(session && queryText && debounced),
    placeholderData: keepPreviousData,
    gcTime: 60_000,
    queryFn: ({ signal }) => apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?' + new URLSearchParams({ q: debounced, limit: String(OUTFIT_PAGE_SIZE), offset: '0' }), { signal }),
  });
  const matches = queryText ? search.data?.items ?? [] : outfitItems;
  const shownOutfits = matches.slice(0, visible);
  const social = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
  });
  // KOL/KOC không nhờ bạn bè chọn giúp (máy chủ cũng từ chối).
  const isKoc = useIsKoc();

  // Giữ cả outfit chứ không chỉ id: món đã chọn có thể không nằm trong kết quả tìm đang hiện.
  const [pickedOutfits, setPickedOutfits] = useState<SavedOutfit[]>([]);
  const picked = pickedOutfits.map((item) => item.id);
  // Mở từ "Chọn nhiều" ở mục Outfit: chọn sẵn đúng các bộ đó khi danh sách tải tới.
  const { outfitIds } = useLocalSearchParams<{ outfitIds?: string }>();
  const [prefill, setPrefill] = useState<string[]>(() => typeof outfitIds === 'string' ? outfitIds.split(',').filter(Boolean).slice(0, MAX_OPTIONS) : []);
  const prefillReady = prefill.map((id) => outfitItems.find((item) => item.id === id)).filter((item): item is SavedOutfit => Boolean(item));
  if (prefill.length > 0 && (prefillReady.length === prefill.length || (outfits.data && !outfits.hasNextPage))) {
    setPrefill([]);
    setPickedOutfits(prefillReady);
  }
  const { hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage } = outfits;
  const prefillWaiting = prefill.length > 0 && !isFetchNextPageError;
  useEffect(() => {
    if (prefillWaiting && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [prefillWaiting, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const [title, setTitle] = useState('');
  const [hours, setHours] = useState<number | null>(null);
  // friends_except: excludedIds là những người bị loại; specific: recipientIds là những người được chọn.
  const [audience, setAudience] = useState<AudienceValue>({ audience: 'friends', excludedIds: [], recipientIds: [] });

  /** Gửi ở nền (publish-queue): rời màn ngay, PublishStatus báo khi xong. */
  const create = (body: Record<string, unknown>) => {
    if (!session) return;
    startPublishing(session.user.id, { kind: 'poll', outfitPoll: body });
    haptic.light();
    router.replace('/polls');
  };

  if (isKoc) {
    return <View style={{ flex: 1, padding: spacing.md, backgroundColor: colors.background }}>
      <Notice tone="info" text={t('Tài khoản KOL/KOC không dùng được tính năng này.')}/>
    </View>;
  }
  const error = (outfits.data ? null : outfits.error) ?? social.error;
  if (error) {
    return (
      <ScreenError
        message={error instanceof Error ? error.message : t('Không thể tải dữ liệu.')}
        onRetry={() => {
          void outfits.refetch();
          void social.refetch();
        }}
      />
    );
  }
  if (!outfits.data || !social.data) return <ScreenLoading variant="grid" label={t('Đang tải dữ liệu…')}/>;

  const friends = social.data.friends;
  // Chỉ bạn bè nhận bình chọn; người theo dõi không còn được tính.
  const recipientCount = audienceCount(audience, friends);
  const toggleOutfit = (outfit: SavedOutfit) => {
    haptic.select();
    setPickedOutfits((list) =>
      list.some((item) => item.id === outfit.id)
        ? list.filter((item) => item.id !== outfit.id)
        : list.length >= MAX_OPTIONS
        ? list
        : [...list, outfit]
    );
  };

  const canSubmit = picked.length >= 2 && recipientCount > 0;

  const submit = () => create({
    outfitIds: picked,
    title: title.trim(),
    ...(hours ? { hours } : {}),
    ...audienceBody(audience),
  });

  return (
    <GuideScope>
      <Stack.Screen
        options={{
          title: t('Tạo bình chọn'),
          headerBackTitle: t('Quay lại'),
          headerShadowVisible: false,
        }}
      />
      <KeyboardScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{
          padding: spacing.md,
          gap: spacing.lg,
          paddingBottom: spacing.xxl * 2,
        }}
      >
        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            padding: spacing.md,
            gap: spacing.md,
            borderWidth: 1,
            borderColor: colors.separator,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <View
                style={{
                  width: 24,
                  height: 24,
                  borderRadius: 12,
                  backgroundColor: brand.primary,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>1</AppText>
              </View>
              <AppText variant="headline" style={{ fontSize: 16 }}>{t('Chọn outfit so sánh')}</AppText>
            </View>
            <View
              style={{
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: radius.full,
                backgroundColor: picked.length >= 2 ? brand.secondary : colors.groupedBackground,
              }}
            >
              <AppText
                variant="caption"
                style={{
                  fontWeight: '700',
                  color: picked.length >= 2 ? brand.primary : colors.secondaryLabel,
                }}
              >
                {picked.length}/{MAX_OPTIONS}{' '}{t('bộ')}</AppText>
            </View>
          </View>

          {outfitItems.length < 2 && !outfits.hasNextPage ? (
            <View
              style={{
                paddingVertical: spacing.lg,
                alignItems: 'center',
                justifyContent: 'center',
                gap: spacing.xs,
              }}
            >
              <AppText variant="subhead" style={{ textAlign: 'center', color: colors.secondaryLabel }}>{t('Bạn cần ít nhất 2 outfit đã lưu để tạo bình chọn.')}</AppText>
              <Pressable
                onPress={() => router.navigate('/(tabs)/home')}
                style={{
                  marginTop: spacing.xs,
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: radius.full,
                  backgroundColor: brand.secondary,
                }}
              >
                <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Đến Phòng thử tạo outfit ngay')}</AppText>
              </Pressable>
            </View>
          ) : (
            <>
            {pickedOutfits.length > 0 && <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {pickedOutfits.map((outfit, index) => (
                <Pressable
                  key={outfit.id}
                  accessibilityRole="button"
                  accessibilityLabel={t('Bỏ chọn {0}', outfit.title || 'Outfit ' + (index + 1))}
                  onPress={() => toggleOutfit(outfit)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: 4, paddingRight: spacing.sm, minHeight: 52, borderRadius: radius.md, borderCurve: 'continuous', backgroundColor: colors.groupedBackground }}
                >
                  <Image source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)} style={{ width: 34, height: 44, borderRadius: radius.sm }} contentFit="cover"/>
                  <AppText variant="caption" style={{ fontWeight: '700', color: colors.label }}>{index + 1}</AppText>
                  <AppIcon name="close" size={14} color={colors.secondaryLabel}/>
                </Pressable>
              ))}
            </View>}
            {(outfitItems.length > VISIBLE_STEP || outfits.hasNextPage) && <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46, paddingHorizontal: spacing.md, borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
              <AppIcon name="search" size={18} color={colors.secondaryLabel}/>
              <TextInput
                value={query}
                onChangeText={(value) => { setQuery(value); setVisible(VISIBLE_STEP); }}
                maxLength={96}
                accessibilityLabel={t('Tìm bộ đồ đã lưu')}
                placeholder={t('Tìm theo tên bộ hoặc món trong bộ…')}
                placeholderTextColor={colors.secondaryLabel}
                returnKeyType="search"
                style={{ flex: 1, minHeight: 44, color: colors.label, fontSize: 16 }}
              />
              {query.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t('Xoá từ khoá')} hitSlop={12} onPress={() => { setQuery(''); setVisible(VISIBLE_STEP); }}><AppIcon name="close" size={18} color={colors.secondaryLabel}/></Pressable>}
            </View>}
            {Boolean(queryText) && search.isError && <Notice tone="error" text={search.error instanceof Error ? search.error.message : t('Không thể tải dữ liệu.')}/>}
            {Boolean(queryText) && debounced === queryText && search.isSuccess && !search.isPlaceholderData && matches.length === 0 && <AppText variant="subhead" style={{ textAlign: 'center', color: colors.secondaryLabel, paddingVertical: spacing.md }}>{t('Chưa tìm thấy bộ đồ phù hợp. Hãy thử tên bộ hoặc tên một món trong bộ.')}</AppText>}
            <GuideTarget id={picked.length < 2 ? 'poll-pick' : undefined} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {shownOutfits.map((outfit) => {
                const order = picked.indexOf(outfit.id);
                const isSelected = order >= 0;
                // Chỉ hiện khi bạn bè cũng sẽ thấy: bật ghi nguồn và bài KOC còn đăng.
                const inspiration = outfit.inspiration?.credit && outfit.inspiration.published ? outfit.inspiration : null;
                return (
                  <Pressable
                    key={outfit.id}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: isSelected }}
                    accessibilityLabel={(outfit.title || 'Outfit') + (inspiration ? t(', lấy cảm hứng từ ') + (inspiration.kocName ?? 'KOC') : '')}
                    onPress={() => toggleOutfit(outfit)}
                    style={{
                      width: '31%',
                      aspectRatio: 4 / 5,
                      borderRadius: radius.lg,
                      overflow: 'hidden',
                      borderWidth: isSelected ? 2.5 : 1,
                      borderColor: isSelected ? brand.primary : colors.separator,
                      backgroundColor: colors.groupedBackground,
                    }}
                  >
                    <Image
                      source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)}
                      style={{ flex: 1 }}
                      contentFit="cover"
                      transition={150}
                    />
                    {inspiration && (
                      <View style={{ position: 'absolute', left: 4, right: 4, bottom: 4 }}>
                        <KocInspirationLink compact postId={inspiration.postId} kocName={inspiration.kocName ?? 'KOC'}/>
                      </View>
                    )}
                    {isSelected && (
                      <Animated.View
                        entering={ZoomIn.duration(160)}
                        style={{
                          position: 'absolute',
                          top: 6,
                          right: 6,
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: brand.primary,
                          borderWidth: 1.5,
                          borderColor: colors.surface,
                        }}
                      >
                        <AppText style={{ color: colors.onBrand, fontWeight: '800', fontSize: 12 }}>
                          {order + 1}
                        </AppText>
                      </Animated.View>
                    )}
                  </Pressable>
                );
              })}
            </GuideTarget>
            </>
          )}
          {(matches.length > visible || (!queryText && outfits.hasNextPage)) && (
            <AppButton
              title={t('Xem thêm')}
              variant="secondary"
              loading={outfits.isFetchingNextPage}
              onPress={() => {
                if (!queryText && visible + VISIBLE_STEP > outfitItems.length && outfits.hasNextPage) void outfits.fetchNextPage();
                setVisible((value) => value + VISIBLE_STEP);
              }}
            />
          )}
          {outfits.isFetchNextPageError && (
            <Notice tone="error" text={outfits.error instanceof Error ? outfits.error.message : t('Không thể tải dữ liệu.')}/>
          )}
        </View>

        <View
          style={{
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            padding: spacing.md,
            gap: spacing.md,
            borderWidth: 1,
            borderColor: colors.separator,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <View
              style={{
                width: 24,
                height: 24,
                borderRadius: 12,
                backgroundColor: brand.primary,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>2</AppText>
            </View>
            <AppText variant="headline" style={{ fontSize: 16 }}>{t('Ghi chú')}</AppText>
          </View>

          <TextInput
            value={title}
            onChangeText={setTitle}
            maxLength={120}
            placeholder={t('Ví dụ: Đi tiệc tối nay, mình nên mặc bộ nào?')}
            placeholderTextColor={colors.secondaryLabel}
            style={{
              minHeight: 46,
              paddingHorizontal: spacing.md,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: colors.separator,
              backgroundColor: colors.background,
              color: colors.label,
              fontSize: 15,
            }}
          />

          <View style={{ gap: spacing.xs }}>
            <AppText variant="caption" style={{ color: colors.secondaryLabel, fontSize: 12 }}>{t('Gợi ý nhanh:')}</AppText>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {QUICK_QUESTIONS.map((idea) => {
                const isActive = title.trim() === idea;
                return (
                  <Pressable
                    key={idea}
                    onPress={() => {
                      haptic.light();
                      setTitle(idea);
                    }}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: radius.full,
                      backgroundColor: isActive ? brand.primary : colors.groupedBackground,
                      borderWidth: 1,
                      borderColor: isActive ? brand.primary : 'transparent',
                    }}
                  >
                    <AppText
                      variant="caption"
                      style={{
                        color: isActive ? colors.onBrand : colors.label,
                        fontWeight: isActive ? '700' : '500',
                      }}
                    >
                      {idea}
                    </AppText>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </View>

        <View style={{ backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.md, gap: spacing.md, borderWidth: 1, borderColor: colors.separator }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <StepBadge n={3}/>
            <AppText variant="headline" style={{ fontSize: 16, flex: 1 }}>{t('Thời hạn nhận bình chọn')}</AppText>
            <AppText variant="caption">{hours ? durationLabel(hours) : t('Mặc định 1 ngày')}</AppText>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {DURATIONS.map((value) => {
              const selected = hours === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  accessibilityHint={selected ? t('Chạm lần nữa để bỏ chọn, dùng mặc định 1 ngày') : undefined}
                  onPress={() => {
                    haptic.select();
                    setHours(selected ? null : value);
                  }}
                  style={{
                    minWidth: 72,
                    minHeight: 44,
                    paddingHorizontal: spacing.md,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: radius.full,
                    backgroundColor: selected ? brand.primary : colors.groupedBackground,
                    borderWidth: 1,
                    borderColor: selected ? brand.primary : colors.separator,
                  }}
                >
                  <AppText style={{ fontSize: 14, fontWeight: selected ? '800' : '600', color: selected ? colors.onBrand : colors.label }}>
                    {durationLabel(value)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.md, gap: spacing.md, borderWidth: 1, borderColor: colors.separator }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
            <StepBadge n={4}/>
            <AppText variant="headline" style={{ fontSize: 16, flex: 1 }}>{t('Gửi cho ai?')}</AppText>
          </View>
          <AudiencePicker
            value={audience}
            onChange={setAudience}
            friends={friends}
            emptyFriends={
              <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.md, gap: spacing.sm }}>
                <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Bạn chưa có bạn bè trên Fitsy.')}</AppText>
                <AppButton title={t('Tìm bạn bè ngay')} variant="secondary" onPress={() => router.navigate({ pathname: '/(tabs)/friends', params: { mode: 'friends' } })} />
              </View>
            }
          />
        </View>

        <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
          <GuideTarget id={canSubmit ? 'poll-submit' : undefined} press={submit}>
            <AppButton title={t('Đăng bình chọn')} icon="people" disabled={!canSubmit} onPress={submit}/>
          </GuideTarget>
          {!canSubmit && (
            <AppText
              variant="caption"
              style={{ textAlign: 'center', color: colors.secondaryLabel, fontSize: 12 }}
            >
              {picked.length < 2
                ? t('Vui lòng chọn ít nhất 2 outfit để so sánh')
                : recipientCount === 0
                ? t('Chưa có ai nhận bình chọn này')
                : ''}
            </AppText>
          )}
        </View>
      </KeyboardScrollView>
    </GuideScope>
  );
}

function StepBadge({ n }: { n: number }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: brand.primary, alignItems: 'center', justifyContent: 'center' }}>
    <AppText style={{ color: colors.onBrand, fontSize: 13, fontWeight: '700' }}>{n}</AppText>
  </View>;
}
