import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeInDown, interpolate, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { Celebrate } from '@/components/celebrate';
import { BottomSheet } from '@/components/bottom-sheet';
import { Notice } from '@/components/notice';
import { KocInspirationLink } from '@/components/outfit-garment-list';
import { AudiencePicker, audienceBody, audienceCount, audienceLabel, audienceOfPoll, type AudienceValue } from '@/components/poll-audience';
import { PollShareLinksSheet } from '@/components/poll-share-links';
import { GuideTarget } from '@/components/guide/guide-target';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useIsKoc } from '@/hooks/use-account-role';
import { useModeration } from '@/hooks/use-moderation';
import { estimateServerClockOffset, formatRemaining, useNow } from '@/hooks/use-now';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, apiRequest, protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialPerson, SocialPoll, SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';
import { pollTitle } from '../../../src/shared/social/poll-title';
import { storeSocialSnapshot } from '@/services/social-cache';
import { showDialog } from '@/components/app-dialog';

const SWIPE_DISTANCE = 110;
/** setTimeout chỉ nhận tối đa khoảng 24,8 ngày. */
const MAX_TIMER_MS = 2_147_000_000;

/** Một dòng trong danh sách kết quả: tiêu đề nhóm hoặc thẻ kết quả bình chọn. */
type ResultRow = { key: string; title: string } | { key: string; poll: SocialPoll; owner: boolean };

const postSocial = (action: string, body: Record<string, unknown>) => apiRequest<SocialSnapshot>('/api/social/' + action, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/**
 * Màn Bình chọn. Mở thẳng một bình chọn: router.push({ pathname: '/polls', params: { poll: id } }) —
 * bình chọn đang chờ mình chọn được đưa lên đầu hàng đợi, bình chọn khác hiện ngay đầu màn.
 */
export default function PollsRoute() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ poll?: string }>();
  const focusId = typeof params.poll === 'string' && params.poll ? params.poll : null;
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  // Cả màn chỉ cần biết bình chọn nào còn hạn; đồng hồ giây chạy riêng trong từng thẻ để danh sách không render lại mỗi giây.
  const tick = useNow(30_000);
  // T15: hẹn giờ đúng lúc bình chọn sớm nhất hết hạn, không đợi nhịp 30 giây.
  const [expiryTick, setExpiryTick] = useState(0);
  const now = Math.max(tick, expiryTick);
  // L30: không tin hẳn đồng hồ máy; ước lượng độ lệch với máy chủ từ dữ liệu máy chủ trả về.
  const clockOffset = useMemo(() => social.data ? estimateServerClockOffset({
    serverTime: social.data.serverTime,
    receivedAt: social.dataUpdatedAt,
    notAfter: [...social.data.polls.map((poll) => poll.createdAt), ...social.data.notifications.map((item) => item.createdAt)],
    openUntil: social.data.polls.filter((poll) => !poll.closed).map((poll) => poll.expiresAt),
  }) : 0, [social.data, social.dataUpdatedAt]);
  const serverNow = now + clockOffset;
  // KOL/KOC không bình chọn và không nhờ bạn bè chọn giúp; chỉ còn xem kết quả bình chọn cũ của mình.
  const isKoc = useIsKoc();
  const moderation = useModeration();
  const act = useMutation({
    mutationFn: ({ action, body }: { action: 'poll-close' | 'poll-winner'; body: Record<string, unknown> }) => postSocial(action, body),
    onSuccess: (snapshot) => { haptic.success(); return storeSocialSnapshot(queryClient, snapshot); },
  });
  // Bình chọn vừa quẹt: ẩn ngay trên máy cho mượt, không đợi máy chủ trả về.
  const [swiped, setSwiped] = useState<string[]>([]);
  // T14: bình chọn đã bỏ qua xuống cuối hàng đợi, theo thứ tự bỏ qua.
  const [skipped, setSkipped] = useState<string[]>([]);
  const [voteError, setVoteError] = useState<string | null>(null);
  const [focusDismissed, setFocusDismissed] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [audiencePoll, setAudiencePoll] = useState<SocialPoll | null>(null);
  const [audienceOpen, setAudienceOpen] = useState(false);
  const [audienceValue, setAudienceValue] = useState<AudienceValue>({ audience: 'friends', excludedIds: [], recipientIds: [] });
  // L22: lỗi xử lý ở cấp hook nên chạy cho mọi lượt bầu, kể cả khi bầu liên tiếp nhiều thẻ.
  const vote = useMutation({
    mutationFn: ({ pollId, outfitId }: { pollId: string; outfitId: string }) => postSocial('vote', { id: pollId, outfitId }),
    onSuccess: (snapshot) => storeSocialSnapshot(queryClient, snapshot),
    onError: (error, { pollId }) => {
      // T15: bình chọn đã bị xoá, đã kết thúc hoặc mình không còn trong người nhận: không đưa thẻ trở lại.
      const gone = error instanceof ApiError && (error.status === 403 || error.status === 404 || error.status === 409);
      if (!gone) setSwiped((list) => list.filter((id) => id !== pollId));
      setVoteError(error instanceof Error ? error.message : t('Chưa thể gửi bình chọn.'));
      void queryClient.invalidateQueries({ queryKey: ['social'] });
    },
  });
  const audienceSave = useMutation({
    mutationFn: ({ id, value }: { id: string; value: AudienceValue }) => postSocial('poll-audience', { id, ...audienceBody(value) }),
    onSuccess: async (snapshot) => {
      haptic.success();
      await storeSocialSnapshot(queryClient, snapshot);
      setAudienceOpen(false);
    },
  });

  const polls = social.data?.polls;
  const nextExpiry = useMemo(() => {
    const upcoming = (polls ?? []).filter((poll) => !poll.closed && poll.expiresAt > serverNow).map((poll) => poll.expiresAt);
    return upcoming.length ? Math.min(...upcoming) : null;
  }, [polls, serverNow]);
  useEffect(() => {
    if (nextExpiry === null) return;
    const delay = Math.min(Math.max(0, nextExpiry - (Date.now() + clockOffset)) + 250, MAX_TIMER_MS);
    const timer = setTimeout(() => {
      setExpiryTick(Date.now());
      // Hết hạn thì hỏi lại máy chủ: kết quả và trạng thái cuối do máy chủ quyết định.
      void queryClient.invalidateQueries({ queryKey: ['social'] });
    }, delay);
    return () => clearTimeout(timer);
  }, [nextExpiry, clockOffset, queryClient]);

  if (social.error && social.data === undefined) return <ScreenError message={social.error instanceof Error ? social.error.message : t('Không thể tải bình chọn.')} onRetry={() => void social.refetch()}/>;
  if (!social.data) return <ScreenLoading variant="cards" label={t('Đang tải bình chọn…')}/>;

  const data = social.data;
  const meId = data.me.id;
  const active = (poll: SocialPoll) => !poll.closed && poll.expiresAt > serverNow;
  const pending = isKoc ? [] : data.polls.filter((poll) => poll.owner.id !== meId && !poll.myVote && active(poll) && !swiped.includes(poll.id) && poll.outfits.length > 0);
  const focusFirst = focusId && !skipped.includes(focusId) ? pending.filter((poll) => poll.id === focusId) : [];
  const toVote = [
    ...focusFirst,
    ...pending.filter((poll) => !focusFirst.includes(poll) && !skipped.includes(poll.id)),
    ...skipped.flatMap((id) => pending.filter((poll) => poll.id === id && !focusFirst.includes(poll))),
  ];
  const mineAll = [...data.polls.filter((poll) => poll.owner.id === meId)].sort((a, b) => b.createdAt - a.createdAt);
  const votedAll = data.polls.filter((poll) => poll.owner.id !== meId && (poll.myVote || !active(poll)));
  // Bình chọn mở từ thông báo / hồ sơ mà không nằm trong hàng đợi: hiện riêng ở đầu màn.
  const focusResult = focusId && !focusFirst.length ? [...mineAll, ...votedAll].find((poll) => poll.id === focusId) ?? null : null;
  const focusMissing = Boolean(focusId) && !focusFirst.length && !focusResult && !data.polls.some((poll) => poll.id === focusId) && !focusDismissed;
  const mine = mineAll.filter((poll) => poll !== focusResult);
  const voted = votedAll.filter((poll) => poll !== focusResult);
  const current = toVote[0];

  const voteFromCard = (poll: SocialPoll, outfitId: string) => {
    setVoteError(null);
    setSwiped((list) => [...list, poll.id]);
    vote.mutate({ pollId: poll.id, outfitId });
  };
  const skip = (poll: SocialPoll) => {
    haptic.light();
    setSkipped((list) => [...list.filter((id) => id !== poll.id), poll.id]);
  };
  // L15: chốt sớm thì hỏi lại, vì bạn bè sẽ không bầu thêm được.
  const confirmClose = (poll: SocialPoll) => showDialog(
    t('Kết thúc bình chọn?'),
    t('Bạn bè sẽ không chọn thêm được nữa. Kết quả hiện tại là kết quả cuối cùng.'),
    [
      { text: t('Huỷ'), style: 'cancel' },
      { text: t('Chốt luôn'), onPress: () => act.mutate({ action: 'poll-close', body: { id: poll.id } }) },
    ],
  );
  const openMenu = (poll: SocialPoll) => poll.owner.id === meId
    ? moderation.openOwnPollMenu(poll.id, pollTitle(poll.title), active(poll))
    : moderation.openMenu({ ownerId: poll.owner.id, ownerName: poll.owner.name, kind: 'poll', id: poll.id });
  const editAudience = (poll: SocialPoll) => {
    audienceSave.reset();
    setAudienceValue(audienceOfPoll(poll, data.friends));
    setAudiencePoll(poll);
    setAudienceOpen(true);
  };
  // L23: người đã chọn đổi được lựa chọn trước khi hết hạn, như web (máy chủ ghi đè phiếu cũ).
  const renderResult = (poll: SocialPoll, owner: boolean, focused = false) => <ResultCard
    poll={poll}
    serverNow={serverNow}
    clockOffset={clockOffset}
    owner={owner}
    focused={focused}
    onMenu={() => openMenu(poll)}
    onClose={owner && active(poll) ? () => confirmClose(poll) : undefined}
    onEditAudience={owner && !isKoc && active(poll) ? () => editAudience(poll) : undefined}
    onWinner={owner ? (outfitId) => act.mutate({ action: 'poll-winner', body: { id: poll.id, outfitId } }) : undefined}
    onChangeVote={!owner && !isKoc && poll.myVote && active(poll) ? (outfitId) => { setVoteError(null); vote.mutate({ pollId: poll.id, outfitId }); } : undefined}
    votingOutfitId={vote.isPending && vote.variables?.pollId === poll.id ? vote.variables.outfitId : null}
    busy={act.isPending}/>;
  const audienceRecipients = audienceCount(audienceValue, data.friends);

  return <>
    <Stack.Screen options={{ title: t('Bình chọn') }}/>
    {/* P11: FlatList chỉ dựng các thẻ kết quả gần màn hình thay vì dựng hết một lần. */}
    <FlatList<ResultRow>
      data={[
        ...(mine.length > 0 ? [{ key: 'h-mine', title: t('Bình chọn của bạn') } as ResultRow] : []),
        ...mine.map((poll) => ({ key: poll.id, poll, owner: true }) as ResultRow),
        ...(voted.length > 0 ? [{ key: 'h-voted', title: t('Bạn đã chọn') } as ResultRow] : []),
        ...voted.map((poll) => ({ key: poll.id, poll, owner: false }) as ResultRow),
      ]}
      keyExtractor={(row) => row.key}
      renderItem={({ item: row }) => 'title' in row
        ? <AppText variant="headline" style={{ marginTop: spacing.lg - spacing.sm }}>{row.title}</AppText>
        : renderResult(row.poll, row.owner)}
      extraData={[serverNow, vote.isPending, vote.variables, act.isPending]}
      initialNumToRender={6}
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      refreshControl={<RefreshControl refreshing={social.isRefetching} onRefresh={() => void social.refetch()}/>}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.sm, paddingBottom: spacing.xxl }}
      ListHeaderComponent={<View style={{ gap: spacing.lg }}>
        {focusMissing && <Notice tone="info" text={t('Bình chọn này không còn khả dụng.')} onDismiss={() => setFocusDismissed(true)}/>}
        {focusResult && renderResult(focusResult, focusResult.owner.id === meId, true)}

        {isKoc
          ? <Notice tone="info" text={t('Tài khoản KOL/KOC không dùng được bình chọn.')}/>
          : current
          ? <View style={{ gap: spacing.sm }}>
              <AppText variant="caption" style={{ textAlign: 'center' }}>{toVote.length}{' '}{t('bình chọn đang chờ · quẹt phải để chọn, quẹt trái để xem bộ khác')}</AppText>
              <SwipeCard key={current.id} poll={current} clockOffset={clockOffset} onVote={(outfitId) => voteFromCard(current, outfitId)} onMenu={() => openMenu(current)}/>
              {toVote.length > 1 && <Pressable accessibilityRole="button" hitSlop={8} onPress={() => skip(current)} style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md }}>
                <AppText variant="subhead" style={{ fontWeight: '700' }}>{t('Bỏ qua, chọn sau')}</AppText>
              </Pressable>}
            </View>
          : <Animated.View entering={FadeIn.duration(240)} style={{ alignItems: 'center', gap: spacing.xs, padding: spacing.lg, borderRadius: radius.xl, backgroundColor: colors.surface }}>
              <AppText style={{ fontSize: 34 }}>🎉</AppText>
              <AppText variant="headline">{t('Bạn đã chọn hết rồi')}</AppText>
              <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Khi bạn bè nhờ chọn outfit, thẻ sẽ hiện ở đây.')}</AppText>
            </Animated.View>}

        {voteError && <Notice tone="error" text={voteError} onDismiss={() => setVoteError(null)}/>}
        {act.error && <Notice tone="error" text={act.error instanceof Error ? act.error.message : t('Thao tác thất bại.')} onDismiss={() => act.reset()}/>}

        {!isKoc && <View style={{ gap: spacing.sm }}>
          <GuideTarget id={data.friends.length > 0 ? 'poll-friends' : undefined} press={() => router.push('/poll-create')}>
            <AppButton title={t('Nhờ bạn bè chọn giúp')} icon="plus" onPress={() => router.push('/poll-create')}/>
          </GuideTarget>
          <GuideTarget id={data.friends.length === 0 && !shareOpen ? 'poll-link' : undefined} press={() => setShareOpen(true)}>
            <AppButton title={t('Chia sẻ bình chọn A/B')} icon="link" variant="secondary" onPress={() => setShareOpen(true)}/>
          </GuideTarget>
        </View>}
      </View>}/>
    <PollShareLinksSheet visible={shareOpen} onClose={() => setShareOpen(false)}/>
    <BottomSheet
      visible={audienceOpen}
      title={t('Ai được xem bình chọn này?')}
      onClose={() => setAudienceOpen(false)}
      onClosed={() => { setAudiencePoll(null); audienceSave.reset(); }}
      dismissable={!audienceSave.isPending}>
      {audiencePoll && <>
        <AudiencePicker value={audienceValue} onChange={setAudienceValue} friends={data.friends}
          emptyFriends={<AppText variant="subhead">{t('Bạn chưa có bạn bè trên Fitsy.')}</AppText>}/>
        <AppText variant="caption">{t('{0} người nhận', audienceRecipients)}{' '}{t('· Người mới được thêm sẽ nhận thông báo.')}</AppText>
        {audienceSave.error && <Notice tone="error" text={audienceSave.error instanceof Error ? audienceSave.error.message : t('Thao tác thất bại.')}/>}
        <AppButton title={t('Lưu')} loading={audienceSave.isPending} disabled={audienceRecipients === 0}
          onPress={() => audienceSave.mutate({ id: audiencePoll.id, value: audienceValue })}/>
      </>}
    </BottomSheet>
  </>;
}

/** Đếm ngược của một thẻ, tự cập nhật mỗi giây mà không kéo cả màn render lại. */
function Remaining({ expiresAt, clockOffset }: { expiresAt: number; clockOffset: number }) {
  const now = useNow(1000);
  return <>{formatRemaining(expiresAt, now + clockOffset)}</>;
}

function MenuButton({ onPress, color }: { onPress: () => void; color?: string }) {
  const colors = useColors();
  return <Pressable accessibilityRole="button" accessibilityLabel={t('Tuỳ chọn khác')} hitSlop={10} onPress={onPress}
    style={{ minWidth: 32, minHeight: 32, alignItems: 'center', justifyContent: 'center' }}>
    <AppText style={{ fontSize: 20, fontWeight: '700', color: color ?? colors.secondaryLabel }}>…</AppText>
  </Pressable>;
}

/**
 * Thẻ quẹt: mỗi lần hiện một phương án. Quẹt phải (hoặc bấm tim) chọn phương án đó; quẹt trái
 * (hoặc bấm ✕) chuyển sang phương án kế tiếp, hết thì vòng lại.
 */
function SwipeCard({ poll, clockOffset, onVote, onMenu }: { poll: SocialPoll; clockOffset: number; onVote: (outfitId: string) => void; onMenu: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const [index, setIndex] = useState(0);
  const x = useSharedValue(0);
  const option = poll.outfits[index % poll.outfits.length]!;

  useEffect(() => { x.set(0); }, [index, x]);

  const next = () => { haptic.light(); setIndex((value) => (value + 1) % poll.outfits.length); };
  const choose = () => {
    // T15: hết hạn trong lúc quẹt thì không gửi phiếu (máy chủ sẽ từ chối); màn tự làm mới khi tới hạn.
    if (poll.expiresAt <= Date.now() + clockOffset) {
      x.set(withSpring(0, { damping: 18, stiffness: 220 }));
      return;
    }
    haptic.success();
    onVote(option.id);
  };
  const fly = (direction: 1 | -1) => {
    'worklet';
    x.set(withTiming(direction * width * 1.2, { duration: 220 }, (finished) => {
      if (!finished) return;
      if (direction > 0) scheduleOnRN(choose);
      else scheduleOnRN(next);
    }));
  };

  const pan = usePanGesture({
    onUpdate: (event) => { 'worklet'; x.set(event.translationX); },
    onDeactivate: (event) => {
      'worklet';
      if (event.translationX > SWIPE_DISTANCE || event.velocityX > 900) fly(1);
      else if (event.translationX < -SWIPE_DISTANCE || event.velocityX < -900) fly(-1);
      else x.set(withSpring(0, { damping: 18, stiffness: 220 }));
    },
  });

  const cardStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { rotate: interpolate(x.get(), [-width, width], [-14, 14]) + 'deg' }],
  }));
  const likeStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [0, SWIPE_DISTANCE], [0, 1], 'clamp') }));
  const skipStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.get(), [-SWIPE_DISTANCE, 0], [1, 0], 'clamp') }));

  return <View style={{ gap: spacing.md }}>
    <GestureDetector gesture={pan}>
      <Animated.View entering={FadeInDown.duration(260)} style={[{ borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.surface, boxShadow: '0 10px 30px rgba(20, 26, 60, 0.18)' }, cardStyle]}>
        <Image source={protectedImageSource(option.frontImageUrl, session?.access_token, 640)} style={{ width: '100%', aspectRatio: 4 / 5, backgroundColor: colors.groupedBackground }} contentFit="cover" transition={150}/>
        <View style={{ position: 'absolute', top: spacing.sm, left: spacing.sm, right: spacing.sm, flexDirection: 'row', gap: 4 }}>
          {poll.outfits.map((item, dot) => <View key={item.id} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: dot === index % poll.outfits.length ? colors.surface : 'rgba(255,255,255,0.45)' }}/>)}
        </View>
        <Animated.View style={[{ position: 'absolute', top: 40, left: spacing.md, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.md, borderWidth: 3, borderColor: colors.success, transform: [{ rotate: '-12deg' }] }, likeStyle]}>
          <AppText style={{ color: colors.success, fontWeight: '900', fontSize: 22 }}>{t('CHỌN!')}</AppText>
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', top: 40, right: spacing.md, paddingHorizontal: 12, paddingVertical: 4, borderRadius: radius.md, borderWidth: 3, borderColor: colors.surface, transform: [{ rotate: '12deg' }] }, skipStyle]}>
          <AppText style={{ color: colors.surface, fontWeight: '900', fontSize: 22 }}>{t('BỘ KHÁC')}</AppText>
        </Animated.View>
        <View style={{ padding: spacing.md, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <AppText variant="caption" style={{ flex: 1, color: brand.accent, fontWeight: '800' }}>{poll.owner.name}{' '}{t('nhờ bạn chọn ·')}{' '}<Remaining expiresAt={poll.expiresAt} clockOffset={clockOffset}/></AppText>
            <MenuButton onPress={onMenu}/>
          </View>
          <AppText variant="headline">{pollTitle(poll.title)}</AppText>
          <AppText variant="caption">{t('Phương án')}{' '}{index % poll.outfits.length + 1}/{poll.outfits.length}</AppText>
          {option.inspiration && <KocInspirationLink postId={option.inspiration.postId} kocName={option.inspiration.koc.name}/>}
        </View>
      </Animated.View>
    </GestureDetector>
    <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.xl }}>
      <RoundButton label={t('Xem bộ khác')} emoji="✕" onPress={() => fly(-1)} color={colors.secondaryLabel}/>
      <RoundButton label={t('Chọn bộ này')} emoji="♥" onPress={() => fly(1)} color={brand.sparkle}/>
    </View>
  </View>;
}

function RoundButton({ label, emoji, onPress, color }: { label: string; emoji: string; onPress: () => void; color: string }) {
  const colors = useColors();
  return <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} scaleTo={0.9}
    style={{ width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, boxShadow: '0 4px 14px rgba(20, 26, 60, 0.15)' }}>
    <AppText style={{ fontSize: 28, color, fontWeight: '800' }}>{emoji}</AppText>
  </PressableScale>;
}

const voterNames = (voters: SocialPerson[]) => voters.length <= 3
  ? voters.map((person) => person.name).join(', ')
  : voters.slice(0, 3).map((person) => person.name).join(', ') + ' ' + t('và {0} người khác', voters.length - 3);

/**
 * Kết quả một bình chọn: thanh phần trăm chạy dần, đánh dấu phương án dẫn đầu và lựa chọn của mình,
 * ai đã chọn phương án nào; chủ bình chọn đổi được người nhận, chốt sớm và lưu outfit thắng (L24).
 */
function ResultCard({ poll, serverNow, clockOffset, owner = false, focused = false, onMenu, onClose, onEditAudience, onWinner, onChangeVote, votingOutfitId, busy }: {
  poll: SocialPoll;
  serverNow: number;
  clockOffset: number;
  owner?: boolean;
  focused?: boolean;
  onMenu: () => void;
  onClose?: () => void;
  onEditAudience?: () => void;
  onWinner?: (outfitId: string) => void;
  onChangeVote?: (outfitId: string) => void;
  votingOutfitId: string | null;
  busy: boolean;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const total = poll.votes.length;
  const counts = poll.outfits.map((outfit) => poll.votes.filter((vote) => vote.outfitId === outfit.id).length);
  const leader = Math.max(0, ...counts);
  const ended = poll.closed || poll.expiresAt <= serverNow;
  // Theo giờ máy thì đã hết hạn nhưng máy chủ chưa báo kết thúc: đang chờ dữ liệu mới.
  const awaitingResult = ended && !poll.closed && !owner && !poll.myVote;
  // Ăn mừng khi bình chọn vừa chốt ngay trước mắt, vừa lưu bộ chính thức, hoặc mở từ thông báo kết quả.
  const [seen, setSeen] = useState({ ended, winnerId: poll.winnerId });
  const [celebration, setCelebration] = useState(focused && ended && leader > 0 ? 1 : 0);
  if (seen.ended !== ended || seen.winnerId !== poll.winnerId) {
    setSeen({ ended, winnerId: poll.winnerId });
    if (leader > 0 && ((ended && !seen.ended) || (poll.winnerId && poll.winnerId !== seen.winnerId))) setCelebration((count) => count + 1);
  }
  return <Animated.View layout={LinearTransition.duration(200)} style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, borderWidth: focused ? 2 : 0, borderColor: brand.accent }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline" numberOfLines={2}>{pollTitle(poll.title)}</AppText>
        <AppText variant="caption">{owner ? '' : poll.owner.name + ' · '}{ended ? t('Đã kết thúc') : <Remaining expiresAt={poll.expiresAt} clockOffset={clockOffset}/>} · {total}{' '}{t('phiếu')}</AppText>
      </View>
      {onClose && <Pressable accessibilityRole="button" disabled={busy} onPress={onClose} hitSlop={8} style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.groupedBackground, opacity: busy ? 0.5 : 1 }}>
        <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Chốt luôn')}</AppText>
      </Pressable>}
      <MenuButton onPress={onMenu}/>
    </View>
    {owner && <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
      <AppText variant="caption">🔒 {audienceLabel(poll.audience)} · {t('{0} người nhận', poll.recipients.length)}</AppText>
      {onEditAudience && <Pressable accessibilityRole="button" hitSlop={8} onPress={onEditAudience}>
        <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Đổi người nhận')}</AppText>
      </Pressable>}
    </View>}
    {awaitingResult
      ? <AppText variant="caption">{t('Đang cập nhật kết quả…')}</AppText>
      : !owner && !poll.myVote && !ended
      ? <AppText variant="caption">{t('Kết quả hiện sau khi bạn chọn.')}</AppText>
      : poll.outfits.map((outfit, index) => {
          const share = total ? counts[index]! / total : 0;
          const leading = counts[index]! === leader && leader > 0;
          const voters = poll.votes.filter((item) => item.outfitId === outfit.id).map((item) => item.user);
          const mine = poll.myVote === outfit.id;
          return <View key={outfit.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, zIndex: leading ? 1 : 0 }}>
            <Celebrate trigger={leading && (!poll.winnerId || poll.winnerId === outfit.id) ? celebration : 0} reach={60} delay={250}>
              <Image source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)} style={{ width: 44, height: 55, borderRadius: radius.sm, backgroundColor: colors.groupedBackground }} contentFit="cover"/>
            </Celebrate>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <AppText variant="caption" style={{ flex: 1, color: colors.label, fontWeight: leading ? '800' : '500' }}>{t('Bộ')}{' '}{index + 1}{leading ? ' 👑' : ''}{mine ? t(' · bạn chọn') : ''}{poll.winnerId === outfit.id ? ' · 🏆 ' + t('Chính thức') : ''}
                </AppText>
                <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{Math.round(share * 100)}%</AppText>
              </View>
              {outfit.inspiration && <KocInspirationLink postId={outfit.inspiration.postId} kocName={outfit.inspiration.koc.name}/>}
              <ShareBar value={share} color={leading ? brand.sparkle : brand.accent}/>
              {voters.length > 0 && <AppText variant="caption" numberOfLines={2}>{voterNames(voters)}</AppText>}
              <View style={{ flexDirection: 'row', gap: spacing.md }}>
                {onChangeVote && !mine && <SmallLink
                  label={votingOutfitId === outfit.id ? t('Đang gửi…') : t('Chọn bộ này')}
                  disabled={votingOutfitId !== null}
                  onPress={() => { haptic.select(); onChangeVote(outfit.id); }}/>}
                {onWinner && ended && leading && poll.winnerId !== outfit.id && <SmallLink
                  label={t('Lưu làm outfit chính thức')}
                  disabled={busy}
                  onPress={() => onWinner(outfit.id)}/>}
              </View>
            </View>
          </View>;
        })}
    {onChangeVote && <AppText variant="caption">{t('Bạn có thể đổi lựa chọn trước khi hết hạn.')}</AppText>}
  </Animated.View>;
}

function SmallLink({ label, onPress, disabled = false }: { label: string; onPress: () => void; disabled?: boolean }) {
  const brand = useBrandColors();
  return <Pressable accessibilityRole="button" disabled={disabled} hitSlop={8} onPress={onPress} style={{ minHeight: 28, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
    <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{label}</AppText>
  </Pressable>;
}

function ShareBar({ value, color }: { value: number; color: string }) {
  const colors = useColors();
  const progress = useSharedValue(0);
  useEffect(() => { progress.set(withTiming(value, { duration: 500 })); }, [progress, value]);
  const style = useAnimatedStyle(() => ({ width: `${Math.max(progress.get() * 100, 2)}%` }));
  return <View style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.groupedBackground }}>
    <Animated.View style={[{ height: 8, borderRadius: 4, backgroundColor: color }, style]}/>
  </View>;
}
