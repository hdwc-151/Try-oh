import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { confirmFriendship } from '@/components/friend-history-toggle';
import { AppIcon } from '@/components/icon';
import { ProfileFeed } from '@/components/profile-feed';
import { Notice } from '@/components/notice';
import { GridEmpty, ImageGrid, PersonName, PillButton, ProfileAvatar, ProfileStat, UnderlineTabs } from '@/components/profile-ui';
import { ScreenError } from '@/components/screen-state';
import { useIsKoc } from '@/hooks/use-account-role';
import { useFollowAction } from '@/hooks/use-follow-action';
import { useFeature } from '@/hooks/use-feature-flags';
import { useModeration } from '@/hooks/use-moderation';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialProfileView, SocialSnapshot } from '@/types/api';
import { personMention, usernameHandle } from '../../../../src/shared/social/username';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';
import { showDialog } from '@/components/app-dialog';

type Tab = 'posts' | 'outfits';
const tabs = [
  { value: 'posts', label: t('Bài đăng') },
  { value: 'outfits', label: 'Outfits' },
] as const satisfies readonly { value: Tab; label: string }[];

/**
 * Hồ sơ người khác. KOL/KOC luôn công khai; người dùng thường theo cài đặt "Ai được xem trang cá nhân".
 * Khi bị giới hạn, máy chủ chỉ trả tên và ảnh đại diện (`locked`), màn hiện thông báo và nút kết bạn.
 * `invite` (từ mã QR) được gửi kèm lời mời kết bạn để vượt qua giới hạn "chỉ nhận lời mời có mã".
 */
export default function UserProfileRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const { id: rawId, invite } = useLocalSearchParams<{ id: string; invite?: string }>();
  const id = typeof rawId === 'string' ? rawId : '';
  const inviteCode = typeof invite === 'string' && invite ? invite : undefined;
  const [tab, setTab] = useState<Tab>('posts');
  const { session } = useAuth();
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const profile = useQuery({
    queryKey: ['social-profile', id],
    queryFn: () => apiRequest<SocialProfileView>('/api/social/profile/' + encodeURIComponent(id)),
    enabled: id.length > 0,
  });
  const followOn = useFeature('follow');
  const follow = useFollowAction();
  const moderation = useModeration();
  // KOL/KOC không theo dõi, không kết bạn (vẫn bỏ theo dõi, từ chối, huỷ lời mời cũ được).
  const isKoc = useIsKoc();
  const friendAction = useMutation({
    mutationFn: ({ action, body }: { action: 'request' | 'request-response' | 'unfriend'; body: Record<string, unknown> }) => apiRequest<SocialSnapshot>('/api/social/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    onSuccess: (snapshot) => {
      void storeSocialSnapshot(queryClient, snapshot);
      void queryClient.invalidateQueries({ queryKey: ['social-profile', id] });
    },
  });

  // T9: vừa chặn người này (từ menu "…", màn Báo cáo hay một bài trên hồ sơ) thì đóng hồ sơ, không hiện màn lỗi.
  // Mở hồ sơ của người đã chặn từ trước thì hiện thông báo thay cho lỗi "Hồ sơ không khả dụng".
  const blocked = Boolean(social.data?.blocked.some((person) => person.id === id));
  // Trạng thái chặn lúc snapshot có lần đầu: chỉ tự đóng khi chặn xảy ra trong lúc đang xem hồ sơ.
  const [blockedAtLoad, setBlockedAtLoad] = useState<boolean | null>(social.data ? blocked : null);
  if (blockedAtLoad === null && social.data) setBlockedAtLoad(blocked);
  const closed = useRef(false);
  useEffect(() => {
    if (!blocked || blockedAtLoad !== false || closed.current) return;
    closed.current = true;
    if (router.canGoBack()) router.back();
  }, [blocked, blockedAtLoad]);

  if (blocked) return <>
    <Stack.Screen options={{ title: t('Hồ sơ') }}/>
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.lg, backgroundColor: colors.background }}>
      <AppIcon name="lock" size={28} color={colors.secondaryLabel}/>
      <AppText variant="headline" style={{ textAlign: 'center' }}>{t('Bạn đã chặn người này')}</AppText>
      <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Bạn có thể bỏ chặn trong Cài đặt.')}</AppText>
      {router.canGoBack() && <AppButton title={t('Quay lại')} variant="secondary" onPress={() => router.back()}/>}
    </View>
  </>;
  if (profile.error) return <>
    <Stack.Screen options={{ title: t('Hồ sơ') }}/>
    <ScreenError message={profile.error instanceof Error ? profile.error.message : t('Không thể tải hồ sơ.')} onRetry={() => void profile.refetch()}/>
  </>;
  if (!profile.data) return <>
    <Stack.Screen options={{ title: t('Hồ sơ') }}/>
    <ActivityIndicator style={{ flex: 1, backgroundColor: colors.background }} color={brand.primary as string}/>
  </>;

  const view = profile.data;
  const person = view.person;
  // L21: snapshot chưa tải xong thì nhận ra chính mình bằng phiên đăng nhập (cùng id người dùng).
  const isMe = (social.data?.me.id ?? session?.user.id) === person.id;
  // Ưu tiên trạng thái mới nhất từ snapshot (vừa bấm Theo dõi ở màn khác), rồi mới tới dữ liệu hồ sơ.
  const following = social.data?.followingIds ? social.data.followingIds.includes(person.id) : Boolean(view.following);
  const posts = view.posts ?? [];
  const polls = view.polls ?? [];
  const postCount = polls.length + posts.filter((post) => post.imageUrls.length > 0).length;
  // Danh sách bạn trong snapshot là mới nhất (vừa kết bạn / huỷ kết bạn); chưa có snapshot thì dùng dữ liệu hồ sơ.
  const friend = social.data ? social.data.friends.some((item) => item.id === person.id) : Boolean(view.friend);
  const incoming = social.data?.incoming.find((request) => request.from.id === person.id);
  const outgoing = social.data?.outgoing.find((request) => request.to.id === person.id);
  const friendError = friendAction.error ?? follow.error;
  // T11: huỷ kết bạn như web (UserProfilePage), luôn hỏi lại trước.
  const confirmUnfriend = () => showDialog(
    t('Huỷ kết bạn'),
    t('Bạn có chắc chắn muốn huỷ kết bạn với') + ' ' + person.name + ' ' + t('không?'),
    [
      { text: t('Giữ lại'), style: 'cancel' },
      { text: t('Xác nhận huỷ'), style: 'destructive', onPress: () => friendAction.mutate({ action: 'unfriend', body: { targetId: person.id } }) },
    ],
  );
  // Lời mời đang chờ chỉ biết khi snapshot đã tải; trước đó không hiện nút kết bạn để tránh gửi trùng.
  const relationReady = social.data !== undefined;

  const onFollowPress = () => {
    if (following) {
      showDialog(t('Bỏ theo dõi {0}?', personMention(person)), undefined, [
        { text: t('Huỷ'), style: 'cancel' },
        { text: t('Bỏ theo dõi'), style: 'destructive', onPress: () => follow.mutate({ action: 'unfollow', targetId: person.id }) },
      ]);
    } else {
      follow.mutate({ action: 'follow', targetId: person.id });
    }
  };

  return <>
    <Stack.Screen options={{
      title: person.name,
      // Báo cáo / chặn người này. Chặn xong không còn xem được hồ sơ: màn tự đóng (xem T9 ở trên).
      headerRight: isMe || !relationReady ? undefined : () => <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Tuỳ chọn khác')}
        hitSlop={12}
        onPress={() => moderation.openMenu({ ownerId: person.id, ownerName: person.name, kind: 'profile' })}>
        <AppText style={{ fontSize: 22, fontWeight: '700', color: colors.label }}>…</AppText>
      </Pressable>,
    }}/>
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: spacing.xxl }}
      refreshControl={<RefreshControl refreshing={profile.isRefetching} onRefresh={() => void profile.refetch()}/>}>
      <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, gap: spacing.md }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg }}>
          <ProfileAvatar path={person.avatar} size={86}/>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-around' }}>
            <ProfileStat value={postCount} label={t('Bài đăng')}/>
            {/* Số người theo dõi chỉ chủ tài khoản KOL/KOC thấy; máy chủ không gửi cho người khác. */}
            {followOn && isMe && person.creator && view.followerCount !== undefined && <ProfileStat value={view.followerCount} label="Followers"/>}
            {followOn && isMe && view.followingCount !== undefined && <ProfileStat value={view.followingCount} label="Following"/>}
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1, gap: 2 }}>
            <PersonName person={person}/>
            {usernameHandle(person.username) && <AppText variant="subhead" numberOfLines={1}>{usernameHandle(person.username)}</AppText>}
          </View>
          {isMe
            ? <PillButton title={t('Hồ sơ của bạn')} variant="outline" onPress={() => router.push('/profile')}/>
            : followOn && person.creator && (!isKoc || following)
              ? <PillButton title={following ? t('Đang theo dõi') : t('Theo dõi')} variant={following ? 'outline' : 'solid'} loading={follow.isPending} onPress={onFollowPress}/>
              : null}
        </View>
        {!isMe && relationReady && ((!isKoc && !person.koc) || friend || incoming || outgoing) && <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          {friend
            ? <PillButton title={t('Bạn bè')} variant="outline" loading={friendAction.isPending} onPress={confirmUnfriend}/>
            : incoming
              ? (isKoc || person.koc)
                ? <PillButton title={t('Từ chối lời mời')} variant="outline" loading={friendAction.isPending} onPress={() => friendAction.mutate({ action: 'request-response', body: { id: incoming.id, decision: 'decline' } })}/>
                : <PillButton title={t('Chấp nhận lời mời')} loading={friendAction.isPending} onPress={() => confirmFriendship(t('Chấp nhận lời mời của {0}?', person.name), t('Chấp nhận'), (sharePast15d) => friendAction.mutate({ action: 'request-response', body: { id: incoming.id, decision: 'accept', sharePast15d } }))}/>
              : outgoing
                ? <PillButton title={t('Huỷ lời mời')} variant="outline" loading={friendAction.isPending} onPress={() => friendAction.mutate({ action: 'request-response', body: { id: outgoing.id, decision: 'cancel' } })}/>
                : <PillButton title={t('Kết bạn')} variant={person.creator ? 'outline' : 'solid'} loading={friendAction.isPending} onPress={() => confirmFriendship(t('Gửi lời mời kết bạn tới {0}?', person.name), t('Gửi lời mời'), (sharePast15d) => friendAction.mutate({ action: 'request', body: { targetId: person.id, sharePast15d, ...(inviteCode ? { inviteCode } : {}) } }))}/>}
        </View>}
        {friendError && <Notice tone="error" text={friendError instanceof Error ? friendError.message : t('Thao tác thất bại.')}/>}
      </View>

      {view.locked
        ? <View style={{ alignItems: 'center', gap: spacing.sm, margin: spacing.md, padding: spacing.xl, borderRadius: radius.xl, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
            <AppIcon name="lock" size={28} color={colors.secondaryLabel}/>
            <AppText variant="headline" style={{ textAlign: 'center' }}>{t('Trang cá nhân được giới hạn')}</AppText>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>{friend ? t('Người này chỉ cho chính họ xem trang cá nhân.') : isKoc ? t('Người này giới hạn ai được xem trang cá nhân.') : t('Kết bạn với ') + personMention(person) + t(' để xem bài đăng và outfit.')}</AppText>
          </View>
        : <>
            <View style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
              <UnderlineTabs options={tabs} value={tab} onChange={setTab}/>
            </View>
            {tab === 'posts'
              ? <ProfileFeed polls={polls} posts={posts} viewerId={social.data?.me.id ?? session?.user.id} emptyText={followOn && person.creator && !following && !isMe && !isKoc ? t('Theo dõi để không bỏ lỡ outfit mới.') : undefined}/>
              : view.outfits.length
                ? <ImageGrid fit="cover" aspectRatio={3 / 4} items={view.outfits.map((outfit) => ({ key: outfit.id, path: outfit.frontImageUrl, title: 'Outfit' }))}/>
                : <GridEmpty icon="hanger" title={t('Chưa có outfit được chia sẻ')}/>}
          </>}
    </ScrollView>
  </>;
}
