import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactElement } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, View, useWindowDimensions } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { GuideTarget } from '@/components/guide/guide-target';
import { AppIcon } from '@/components/icon';
import { timeAgo } from '@/components/notifications-sheet';
import { PollSummaryCard } from '@/components/profile-feed';
import { GridEmpty, PersonName, ProfileAvatar } from '@/components/profile-ui';
import { ScreenError } from '@/components/screen-state';
import { Notice } from '@/components/notice';
import { ListSkeleton } from '@/components/skeleton';
import { useIsKoc } from '@/hooks/use-account-role';
import { useModeration } from '@/hooks/use-moderation';
import { useNow } from '@/hooks/use-now';
import { useChromeScroll } from '@/providers/chrome-provider';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialPoll, SocialPost, SocialSnapshot } from '@/types/api';
import { FEED_PAGE_SIZE, mergeFeed, type FeedEntry } from '../../../src/shared/social/feed';
import { t } from '@/i18n';

const VISIBILITY_LABEL = { private: t('Chỉ mình tôi'), friends: t('Bạn bè'), groups: t('Nhóm'), public: t('Công khai') } as const;

/**
 * Bảng tin trên app: bài đăng của bạn bè và bình chọn, xếp chung theo thời gian. Bình chọn còn mở
 * đang chờ mình chọn lên đầu. Tải lại bằng kéo xuống (không tự tải định kỳ).
 */
export function SocialFeed({ header }: { header: ReactElement }) {
  const colors = useColors();
  const brand = useBrandColors();
  const onChromeScroll = useChromeScroll();
  const isKoc = useIsKoc();
  const now = useNow(60_000);
  const [visible, setVisible] = useState(FEED_PAGE_SIZE);
  const query = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
  });

  const data = query.data;
  const me = data?.me.id;
  const entries = data
    ? mergeFeed(data.posts ?? [], data.polls, (poll) => !isKoc && !poll.closed && !poll.myVote && poll.owner.id !== me && poll.expiresAt > now)
    : [];
  const shown = entries.slice(0, visible);

  // P11: FlatList chỉ dựng các thẻ gần màn hình, nên bấm "Xem thêm" nhiều lần không giữ hết ảnh trong bộ nhớ.
  // KOL/KOC đăng bài qua KOC Studio (web), không đăng ảnh hay tạo bình chọn trên bảng tin: máy chủ từ chối.
  const listHeader = <View style={{ gap: spacing.md }}>
    {header}
    {!isKoc && <View style={{ flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.md }}>
      <GuideTarget id="post-open" press={() => router.push('/post-create')} style={{ flex: 1 }}>
        <AppButton title={t('Đăng ảnh')} icon="photo" onPress={() => router.push('/post-create')}/>
      </GuideTarget>
      <GuideTarget id={data?.friends.length ? 'poll-friends' : undefined} press={() => router.push('/poll-create')} style={{ flex: 1 }}>
        <AppButton title={t('Tạo bình chọn')} icon="people" variant="secondary" onPress={() => router.push('/poll-create')}/>
      </GuideTarget>
    </View>}
    {/* Tải lại thất bại khi đã có dữ liệu: giữ bảng tin cũ và báo lỗi. */}
    {query.error && data
      ? <View style={{ paddingHorizontal: spacing.md }}>
          <Notice tone="error" text={query.error instanceof Error ? query.error.message : t('Chưa tải được bảng tin')}/>
        </View>
      : null}
  </View>;

  return <FlatList<FeedEntry<SocialPost, SocialPoll>>
    data={!data ? [] : shown}
    keyExtractor={(entry) => entry.kind + '-' + entry.id}
    renderItem={({ item: entry }) => entry.kind === 'post'
      ? <FeedPostCard post={entry.post} me={me} now={now}/>
      : <View style={{ paddingHorizontal: spacing.md }}><PollSummaryCard poll={entry.poll} now={now} viewerId={me} withMenu={Boolean(me)}/></View>}
    extraData={now}
    initialNumToRender={4}
    windowSize={7}
    contentInsetAdjustmentBehavior="automatic"
    scrollEventThrottle={16}
    onScroll={onChromeScroll}
    refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={brand.primary}/>}
    contentContainerStyle={{ paddingBottom: spacing.xxl, gap: spacing.md }}
    ListHeaderComponent={listHeader}
    ListEmptyComponent={query.error && !data
      ? <ScreenError message={query.error instanceof Error ? query.error.message : t('Chưa tải được bảng tin')} onRetry={() => void query.refetch()}/>
      : !data
        ? <View accessibilityRole="progressbar" accessibilityLabel={t('Đang tải…')} style={{ paddingHorizontal: spacing.md }}><ListSkeleton/></View>
        : <GridEmpty title={t('Chưa có outfit nào')} text={t('Tải ảnh để chia sẻ với bạn bè hoặc tạo bình chọn.')}/>}
    ListFooterComponent={entries.length > shown.length
      ? <Pressable
          accessibilityRole="button"
          onPress={() => setVisible((count) => count + FEED_PAGE_SIZE)}
          style={{ alignSelf: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator }}>
          <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>{t('Xem thêm')}</AppText>
        </Pressable>
      : undefined}/>;
}

function FeedPostCard({ post, me, now }: { post: SocialPost; me?: string; now: number }) {
  const colors = useColors();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const moderation = useModeration();
  const isMine = post.owner.id === me;
  const images = post.imageUrls.slice(0, 3);
  const cellWidth = images.length > 1 ? Math.round(width * 0.72) : width;
  const cellHeight = Math.round(cellWidth * 5 / 4);
  const openProfile = () => isMine ? router.push('/profile') : router.push({ pathname: '/user/[id]', params: { id: post.owner.id } });

  return <View style={{ backgroundColor: colors.surface, borderTopWidth: 1, borderBottomWidth: 1, borderColor: colors.separator }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Xem trang cá nhân {0}', post.owner.name)} onPress={openProfile} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 }}>
        <ProfileAvatar path={post.owner.avatar} size={38}/>
        <View style={{ flex: 1 }}>
          <PersonName person={post.owner} variant="body"/>
          <AppText variant="caption">{VISIBILITY_LABEL[post.visibility]} · {timeAgo(post.createdAt, now)}</AppText>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={isMine ? t('Xoá bài đăng') : t('Tuỳ chọn khác')}
        hitSlop={10}
        disabled={moderation.pending}
        onPress={() => isMine
          ? moderation.confirmDelete('post', post.id)
          : moderation.openMenu({ ownerId: post.owner.id, ownerName: post.owner.name, kind: 'post', id: post.id }, undefined, true)}
        style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
        {isMine
          ? <AppIcon name="trash" size={18} color={colors.secondaryLabel}/>
          : <AppText style={{ fontSize: 22, fontWeight: '700', color: colors.secondaryLabel }}>…</AppText>}
      </Pressable>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} scrollEnabled={images.length > 1} contentContainerStyle={{ gap: 2 }}>
      {images.map((path, index) => <Pressable
        key={path}
        accessibilityRole="imagebutton"
        accessibilityLabel={t('Outfit {0} của {1}', index + 1, post.owner.name)}
        onPress={() => router.push({ pathname: '/image-viewer', params: { uri: path, title: post.caption || t('Bài đăng') } })}>
        <Image source={protectedImageSource(path, session?.access_token, 640)} style={{ width: cellWidth, height: cellHeight, backgroundColor: colors.groupedBackground }} contentFit="cover" transition={150} recyclingKey={path}/>
      </Pressable>)}
    </ScrollView>
    {post.caption ? <AppText variant="body" style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm }}>{post.caption}</AppText> : null}
  </View>;
}
