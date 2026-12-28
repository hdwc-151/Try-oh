import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { GridEmpty } from '@/components/profile-ui';
import { PressableScale } from '@/components/pressable-scale';
import { useIsKoc } from '@/hooks/use-account-role';
import { useModeration } from '@/hooks/use-moderation';
import { formatRemaining, useNow } from '@/hooks/use-now';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { fetchKocPublicIds, kocKeys, kocPostHref } from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialPoll, SocialPost } from '@/types/api';
import { useFeature } from '@/hooks/use-feature-flags';
import { t } from '@/i18n';
import { pollTitle } from '../../../src/shared/social/poll-title';

/**
 * Mục "Bài đăng" trên trang cá nhân: bình chọn (mới nhất trước) rồi lưới ảnh đã đăng.
 * Chạm một bình chọn mở đúng bình chọn đó trên màn bình chọn, nơi người nhận quẹt chọn và chủ xem kết quả.
 * Ô của bài KOC đã duyệt mở màn chi tiết bài (món, Mua, Phối lại); ô khác mở trình xem ảnh.
 * onBlocked: chạy sau khi chặn chủ một bài/bình chọn qua menu "…". Không cần truyền trên trang cá nhân của người
 * khác: app/user/[id].tsx tự đóng khi người đó vào danh sách chặn.
 */
export function ProfileFeed({ polls, posts, viewerId, emptyText, onBlocked }: { polls: SocialPoll[]; posts: SocialPost[]; viewerId?: string; emptyText?: string; onBlocked?: () => void }) {
  const now = useNow(60_000);
  const kocEnabled = useFeature('koc');
  const imagePosts = posts.filter((post) => post.imageUrls.length > 0);
  // Chỉ bài của KOL/KOC mới có thể là bài KOC; hỏi máy chủ bài nào đã đăng để gắn món.
  const creatorIds = imagePosts.filter((post) => post.creator).map((post) => post.id).slice(0, 60);
  const kocPosts = useQuery({
    queryKey: kocKeys.publicIds(creatorIds),
    queryFn: () => fetchKocPublicIds(creatorIds),
    enabled: kocEnabled && creatorIds.length > 0,
    staleTime: 60_000,
  });
  const kocItemCounts = new Map((kocPosts.data ?? []).map((post) => [post.id, post.items.length]));
  if (!polls.length && !imagePosts.length) return <GridEmpty title={t('Chưa có bài đăng')} text={emptyText}/>;
  return <View style={{ gap: spacing.md }}>
    {polls.length > 0 && <View style={{ gap: spacing.sm, paddingHorizontal: spacing.md }}>
      {[...polls].sort((a, b) => b.createdAt - a.createdAt).map((poll) => <PollSummaryCard key={poll.id} poll={poll} now={now} viewerId={viewerId} withMenu={Boolean(viewerId)} onBlocked={onBlocked}/>)}
    </View>}
    {imagePosts.length > 0 && <PostGrid posts={imagePosts} kocItemCounts={kocItemCounts} viewerId={viewerId} onBlocked={onBlocked}/>}
  </View>;
}

/** Lưới 3 cột ảnh bìa bài đăng (tỉ lệ 3:4). Bài KOC có nhãn số món ở góc. */
function PostGrid({ posts, kocItemCounts, viewerId, onBlocked }: { posts: SocialPost[]; kocItemCounts: Map<string, number>; viewerId?: string; onBlocked?: () => void }) {
  const colors = useColors();
  const moderation = useModeration();
  const { session } = useAuth();
  const { width } = useWindowDimensions();
  const gap = 2;
  const cell = Math.floor((width - gap * 2) / 3);
  const height = Math.round(cell * 4 / 3);
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
    {posts.map((post) => {
      const path = post.imageUrls[0]!;
      const itemCount = kocItemCounts.get(post.id);
      const isKocPost = itemCount !== undefined;
      const title = post.caption || t('Bài đăng');
      return <PressableScale
        key={post.id}
        scaleTo={0.97}
        accessibilityRole={isKocPost ? 'button' : 'imagebutton'}
        accessibilityLabel={isKocPost ? t('Bài KOC: {0}. {1} món', title, itemCount) : title}
        accessibilityHint={isKocPost ? t('Mở bài để xem món và phối lại') : undefined}
        onPress={() => isKocPost
          ? router.push(kocPostHref(post.id))
          : router.push({ pathname: '/image-viewer', params: { uri: path, title } })}
        style={{ width: cell, height, backgroundColor: colors.surface }}>
        <Image source={protectedImageSource(path, session?.access_token, 320)} style={{ width: cell, height }} contentFit="cover" transition={150} recyclingKey={post.id}/>
        {isKocPost && itemCount > 0 && <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.full, backgroundColor: 'rgba(20, 26, 60, 0.6)' }}>
          <AppIcon name="bag" size={11} color={colors.onBrand}/>
          <AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700', fontSize: 11 }}>{itemCount}{' '}{t('món')}</AppText>
        </View>}
        {viewerId && <Pressable
          accessibilityRole="button"
          accessibilityLabel={post.owner.id === viewerId ? t('Xoá bài đăng') : t('Tuỳ chọn khác')}
          hitSlop={8}
          disabled={moderation.pending}
          onPress={() => post.owner.id === viewerId
            ? moderation.confirmDelete('post', post.id)
            : moderation.openMenu({ ownerId: post.owner.id, ownerName: post.owner.name, kind: 'post', id: post.id }, onBlocked)}
          style={{ position: 'absolute', top: 4, right: 4, width: 28, height: 28, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.45)' }}>
          <AppText style={{ fontSize: 16, lineHeight: 18, fontWeight: '700', color: colors.onBrand }}>…</AppText>
        </Pressable>}
      </PressableScale>;
    })}
  </View>;
}

const AUDIENCE_LABEL = { public: t('Công khai'), friends: t('Bạn bè'), friends_except: t('Bạn bè ngoại trừ'), specific: t('Cụ thể') } as const;


/** onBlocked: chỉ truyền khi màn đang mở là nội dung của chủ bình chọn (vd. trang cá nhân) và cần rời đi sau khi chặn. */
export function PollSummaryCard({ poll, now, viewerId, withMenu = false, onBlocked }: { poll: SocialPoll; now: number; viewerId?: string; withMenu?: boolean; onBlocked?: () => void }) {
  const colors = useColors();
  const moderation = useModeration();
  const brand = useBrandColors();
  const { session } = useAuth();
  const isKoc = useIsKoc();
  const ended = poll.closed || poll.expiresAt <= now;
  const isOwner = viewerId === poll.owner.id;
  const status = ended ? t('Đã kết thúc') : formatRemaining(poll.expiresAt, now);
  const voteLine = isOwner
    ? t('{0} người đã bình chọn', poll.votes.length)
    : poll.myVote ? t('Bạn đã chọn') : ended ? t('Bạn chưa chọn') : isKoc ? t('Đang mở bình chọn') : t('Chạm để chọn giúp');
  return <PressableScale
    accessibilityRole="button"
    accessibilityLabel={t('Bình chọn {0}. {1}. {2}', pollTitle(poll.title), status, voteLine)}
    onPress={() => router.push({ pathname: '/polls', params: { poll: poll.id } })}
    scaleTo={0.98}
    style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
      <AppIcon name="people" size={15} color={brand.accent}/>
      <AppText variant="caption" style={{ color: brand.accent, fontWeight: '700' }}>{t('Bình chọn')}</AppText>
      <AppText variant="caption">· {status}{poll.audience ? ` · ${AUDIENCE_LABEL[poll.audience]}` : ''}</AppText>
      <View style={{ flex: 1 }}/>
      {withMenu
        ? <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Tuỳ chọn khác')}
            hitSlop={10}
            disabled={moderation.pending}
            onPress={() => isOwner
              ? moderation.openOwnPollMenu(poll.id, pollTitle(poll.title), !ended)
              : moderation.openMenu({ ownerId: poll.owner.id, ownerName: poll.owner.name, kind: 'poll', id: poll.id }, onBlocked)}
            style={{ width: 28, height: 22, alignItems: 'flex-end', justifyContent: 'center' }}>
            <AppText style={{ fontSize: 18, lineHeight: 20, fontWeight: '700', color: colors.secondaryLabel }}>…</AppText>
          </Pressable>
        : <AppIcon name="chevronRight" size={14} color={colors.secondaryLabel}/>}
    </View>
    <AppText variant="headline" numberOfLines={2} style={{ fontSize: 16 }}>{pollTitle(poll.title)}</AppText>
    <View style={{ flexDirection: 'row', gap: spacing.xs }}>
      {poll.outfits.map((outfit) => {
        const winner = ended && poll.winnerId === outfit.id;
        const mine = poll.myVote === outfit.id;
        return <View key={outfit.id} style={{ flex: 1, aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.groupedBackground, borderWidth: winner || mine ? 2 : 0, borderColor: brand.primary }}>
          <Image source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={150} recyclingKey={outfit.id}/>
        </View>;
      })}
    </View>
    <AppText variant="caption">{voteLine}</AppText>
  </PressableScale>;
}
