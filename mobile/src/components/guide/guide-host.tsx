import { useIsMutating, useQuery } from '@tanstack/react-query';
import { router, useSegments, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { GuideOverlay, useCoach, useCoachTracker } from '@/components/guide/guide-target';
import { AppIcon } from '@/components/icon';
import { useIsKoc } from '@/hooks/use-account-role';
import { useFeatureFlags } from '@/hooks/use-feature-flags';
import { useGarmentCatalog } from '@/hooks/use-garment-catalog';
import { apiRequest } from '@/services/api-client';
import { GUIDE_TASKS } from '@/services/guide-steps';
import { guide, useGuide } from '@/services/guide-store';
import { haptic } from '@/services/haptics';
import { usePublishEntries } from '@/services/publish-queue';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { PageResponse, SavedOutfit, SocialSnapshot, TryOnResult } from '@/types/api';
import { filterGuideTasks, GUIDE_TITLES, lockReason, type GuideCounts, type GuideTask, type GuideTaskId } from '../../../../src/shared/guide/tasks';
import { t } from '@/i18n';

/** Chiều cao thanh tab (app-tabs.tsx). */
const TAB_BAR_HEIGHT = 64;
/** Thanh "Tạo outfit ngay" ghim ở đáy tab Thử đồ AI: nút thu nhỏ nằm phía trên. */
const TRY_ON_BAR_HEIGHT = 112;
/** Chừa chỗ cho thẻ trạng thái đăng bài ở cùng mép dưới. */
const PUBLISH_CARD_HEIGHT = 68;
const DONE_VISIBLE_MS = 8_000;

/** Bảng việc "Bắt đầu với Fitsy" và lớp hướng dẫn, đặt một lần ở gốc app. KOC chưa có bảng việc riêng. */
export function GuideHost({ userId }: { userId: string }) {
  const isKoc = useIsKoc();
  const { userId: loadedUser, status } = useGuide();
  useEffect(() => { void guide.load(userId); }, [userId]);
  if (isKoc || loadedUser !== userId || status === 'off') return null;
  return <GuideRunner key={userId}/>;
}

function GuideRunner() {
  const { status, done, active, acked, justDone, finished, quiet } = useGuide();
  const enabled = status === 'open' || status === 'minimized';
  const insets = useSafeAreaInsets();
  const segments: string[] = useSegments();
  const inTabs = segments[0] === '(tabs)';
  const entries = usePublishEntries();
  const flags = useFeatureFlags();
  const { try_on: tryOn, social: socialOn } = flags;
  const tasks = useMemo(() => filterGuideTasks(GUIDE_TASKS, { tryOn, social: socialOn }), [tryOn, socialOn]);

  // Cùng khoá với Tủ đồ và Phòng thử nên không tải thêm lần nào.
  const garments = useGarmentCatalog();
  const outfitCount = useQuery({
    queryKey: ['saved-outfits', 'count'],
    queryFn: () => apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?limit=1&offset=0').then((page) => page.total),
  });
  const results = useQuery({ queryKey: ['try-on-results'], queryFn: () => apiRequest<{ items: TryOnResult[] }>('/api/generations/results') });
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social'), enabled: enabled && socialOn });
  const counts: GuideCounts = { garments: garments.data?.pages[0]?.total ?? null, outfits: outfitCount.data ?? null };
  const loaded = counts.garments !== null && counts.outfits !== null && (!socialOn || social.data !== undefined);

  // Tự bật một lần cho tài khoản chưa có món và chưa có bộ nào; tài khoản đang dùng thì không bao giờ tự thấy.
  const decided = useRef(false);
  useEffect(() => {
    if (status !== 'none' || decided.current || counts.garments === null || counts.outfits === null) return;
    decided.current = true;
    if (counts.garments === 0 && counts.outfits === 0) guide.open();
  }, [status, counts.garments, counts.outfits]);

  const me = social.data?.me.id;
  const detected: Record<GuideTaskId, boolean> = {
    add: (counts.garments ?? 0) > 0,
    try: (counts.outfits ?? 0) > 0 || Boolean(results.data?.items.some((item) => item.angle === 'front')),
    post: Boolean(me && social.data?.posts?.some((post) => post.owner.id === me)),
    poll: Boolean(me && social.data?.polls.some((poll) => poll.owner.id === me)),
  };
  const isDone = (id: GuideTaskId) => done.includes(id) || detected[id];
  // Việc đã xong thì không báo lần nữa, nếu không "Xem lại" sẽ dừng ngay khi vừa bắt đầu.
  const fresh = enabled ? tasks.filter(({ id }) => detected[id] && !done.includes(id)).map(({ id }) => id).join(',') : '';
  useEffect(() => {
    for (const id of fresh.split(',').filter(Boolean)) guide.complete(id as GuideTaskId);
  }, [fresh]);

  // Chỉ chúc mừng khi việc cuối được làm xong lúc bảng đang chạy, không phải khi mở lại bảng đã tích đủ.
  const allDone = tasks.every(({ id }) => isDone(id));
  const wasAllDone = useRef<boolean | null>(null);
  useEffect(() => {
    if (!enabled || !loaded) return;
    if (wasAllDone.current === false && allDone) guide.retire();
    wasAllDone.current = allDone;
  }, [enabled, loaded, allDone]);

  // Đang gửi bài hay AI đang chạy: màn đã tự báo tiến trình, không chỉ thêm gì.
  const extracting = useIsMutating({ mutationKey: ['ai-extract'] }) > 0;
  const generating = useIsMutating({ mutationKey: ['try-on-generate'] }) > 0;
  const busy = (active === 'add' && extracting) || (active === 'try' && generating)
    || ((active === 'post' || active === 'poll') && entries.some((entry) => entry.status !== 'done' && entry.job.kind === active));
  const task = enabled ? tasks.find((item) => item.id === active) ?? null : null;
  useCoachTracker(busy ? null : task, acked);
  const coach = useCoach();

  useEffect(() => {
    if (!justDone) return;
    const timer = setTimeout(guide.dismissDone, DONE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [justDone]);

  if (!enabled) return null;

  const goTo = (id: GuideTaskId) => {
    if (id === 'add') router.navigate('/(tabs)/wardrobe' as Href);
    else if (id === 'try') router.navigate('/(tabs)/home');
    else if (id === 'poll' && social.data?.friends.length === 0) router.navigate('/polls');
    else router.navigate({ pathname: '/(tabs)/friends', params: { mode: 'feed' } });
  };
  const start = (id: GuideTaskId) => { haptic.light(); guide.start(id); goTo(id); };

  const doneCount = tasks.filter(({ id }) => isDone(id)).length;
  const paused = task !== null && !busy && coach === 'paused';
  const floating = paused ? <Paused title={task.title} onResume={() => goTo(task.id)}/>
    : task ? null
    : finished ? <Finished onClose={guide.turnOff}/>
    : status === 'open' ? <Board tasks={tasks} counts={counts} doneCount={doneCount} isDone={isDone} onStart={start}/>
    : justDone ? <JustDone title={GUIDE_TITLES[justDone]} left={tasks.length - doneCount}/>
    : !inTabs || quiet > 0 ? null
    : <Pill done={doneCount} total={tasks.length}/>;
  const compact = !paused && !finished && status !== 'open' && !justDone;
  const bottom = insets.bottom + TAB_BAR_HEIGHT + spacing.sm
    + (compact && segments[1] === 'home' ? TRY_ON_BAR_HEIGHT : 0)
    + (entries.length ? PUBLISH_CARD_HEIGHT : 0);

  return <>
    {floating && <View pointerEvents="box-none" style={{ position: 'absolute', left: spacing.md, right: spacing.md, bottom, alignItems: compact ? 'flex-end' : 'stretch' }}>{floating}</View>}
    {!busy && <GuideOverlay top={insets.top} bottom={inTabs ? insets.bottom + TAB_BAR_HEIGHT : insets.bottom}/>}
  </>;
}

function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <Animated.View
    entering={FadeInDown.duration(220)}
    exiting={FadeOut.duration(140)}
    style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, boxShadow: '0 8px 24px rgba(20, 26, 60, 0.18)' }}>
    {children}
  </Animated.View>;
}

function TextButton({ label, primary = false, accessibilityLabel, onPress }: { label: string; primary?: boolean; accessibilityLabel?: string; onPress: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={accessibilityLabel ?? label}
    hitSlop={4}
    onPress={onPress}
    style={({ pressed }) => ({ minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.full, backgroundColor: primary ? brand.primary : 'transparent', opacity: pressed ? 0.7 : 1 })}>
    <AppText selectable={false} variant="subhead" style={{ fontWeight: '700', color: primary ? colors.onBrand : colors.secondaryLabel }}>{label}</AppText>
  </Pressable>;
}

function Board({ tasks, counts, doneCount, isDone, onStart }: {
  tasks: GuideTask[];
  counts: GuideCounts;
  doneCount: number;
  isDone: (id: GuideTaskId) => boolean;
  onStart: (id: GuideTaskId) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Card>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <AppText accessibilityRole="header" variant="headline" style={{ flex: 1 }}>{t('Bắt đầu với Fitsy')}</AppText>
      <AppText variant="subhead" style={{ fontVariant: ['tabular-nums'] }}>{doneCount}/{tasks.length}</AppText>
    </View>
    {tasks.map(({ id, title }) => {
      const done = isDone(id);
      const reason = lockReason(id, counts);
      const action = done ? t('Xem lại') : t('Bắt đầu');
      return <View key={id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48 }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: done ? brand.primary : colors.groupedBackground }}>
          {done ? <AppIcon name="check" size={14} color={colors.onBrand}/> : reason ? <AppIcon name="lock" size={13} color={colors.secondaryLabel}/> : null}
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="body" style={{ fontWeight: '600', color: done || reason ? colors.secondaryLabel : colors.label }}>{title}</AppText>
          {!done && reason ? <AppText variant="caption">{reason}</AppText> : null}
        </View>
        {!reason && <TextButton label={action} accessibilityLabel={action + ': ' + title} primary={!done} onPress={() => onStart(id)}/>}
      </View>;
    })}
    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
      <TextButton label={t('Tắt hướng dẫn')} onPress={() => { haptic.select(); guide.turnOff(); }}/>
      <TextButton label={t('Để sau')} onPress={() => { haptic.select(); guide.minimize(); }}/>
    </View>
  </Card>;
}

function JustDone({ title, left }: { title: string; left: number }) {
  return <Card>
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">{t('Xong: {0}', title)}</AppText>
        <AppText variant="caption">{left > 0 ? t('Còn {0} việc nên thử.', left) : t('Bạn đã thử hết các tính năng chính!')}</AppText>
      </View>
      <TextButton label={t('Xem tiếp')} primary onPress={() => { haptic.light(); guide.open(); }}/>
    </View>
  </Card>;
}

function Finished({ onClose }: { onClose: () => void }) {
  return <Card>
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <AppText variant="headline" style={{ flex: 1 }}>{t('Bạn đã thử hết các tính năng chính!')}</AppText>
      <TextButton label={t('Đóng')} primary onPress={onClose}/>
    </View>
  </Card>;
}

function Paused({ title, onResume }: { title: string; onResume: () => void }) {
  return <Card>
    <AppText variant="subhead" style={{ fontWeight: '600' }}>{t('Đang hướng dẫn: {0}', title)}</AppText>
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
      <TextButton label={t('Dừng')} onPress={() => { haptic.select(); guide.stop(); }}/>
      <TextButton label={t('Tiếp tục')} primary onPress={() => { haptic.light(); onResume(); }}/>
    </View>
  </Card>;
}

function Pill({ done, total }: { done: number; total: number }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Animated.View entering={FadeInDown.duration(200)} exiting={FadeOut.duration(120)}>
    <Pressable
      accessibilityRole="button"
      onPress={() => { haptic.light(); guide.open(); }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, boxShadow: '0 4px 14px rgba(20, 26, 60, 0.18)' }}>
      <AppIcon name="checkboxOn" size={18} color={brand.primary}/>
      <AppText selectable={false} variant="subhead" style={{ fontWeight: '700', color: colors.label }}>{t('Bắt đầu {0}/{1}', done, total)}</AppText>
    </Pressable>
  </Animated.View>;
}
