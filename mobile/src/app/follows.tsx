import { useQuery } from '@tanstack/react-query';
import { Redirect, Stack, router } from 'expo-router';
import { type ReactNode, useMemo, useState } from 'react';
import { Pressable, RefreshControl, TextInput, View } from 'react-native';

import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { GridEmpty, PersonName, PillButton, ProfileAvatar } from '@/components/profile-ui';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useIsKoc } from '@/hooks/use-account-role';
import { useFeature } from '@/hooks/use-feature-flags';
import { useFollowAction } from '@/hooks/use-follow-action';
import { apiRequest } from '@/services/api-client';
import { radius, spacing, useColors } from '@/theme';
import type { SocialPerson, SocialSnapshot } from '@/types/api';
import { personMention, usernameHandle } from '../../../src/shared/social/username';
import { t } from '@/i18n';
import { showDialog } from '@/components/app-dialog';

const normalize = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();
const matches = (person: SocialPerson, term: string) => !term || normalize(person.name + ' ' + person.username).includes(term);

/**
 * Danh sách KOL/KOC đang theo dõi: bỏ theo dõi và nhận gợi ý KOL/KOC.
 * Không có danh sách người theo dõi; KOL/KOC chỉ thấy tổng số ở trang cá nhân của mình.
 */
export default function FollowsRoute() {
  // Theo dõi đang tắt: mở bằng liên kết cũ thì về trang Cá nhân.
  const followOn = useFeature('follow');
  if (!followOn) return <Redirect href="/profile"/>;
  return <FollowsScreen/>;
}

function FollowsScreen() {
  const colors = useColors();
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const follow = useFollowAction();
  // KOL/KOC không theo dõi ai: chỉ còn bỏ theo dõi những người đã theo dõi từ trước.
  const isKoc = useIsKoc();
  const [search, setSearch] = useState('');
  // Bỏ theo dõi xong vẫn giữ hàng trong danh sách (đổi thành nút "Theo dõi") để lỡ tay thì bấm lại được ngay.
  const [recentlyUnfollowed, setRecentlyUnfollowed] = useState<SocialPerson[]>([]);
  const term = normalize(search.replace(/^@/, ''));

  const data = social.data;
  const following = useMemo(() => data?.following ?? [], [data?.following]);
  const followingIds = useMemo(() => new Set(following.map((person) => person.id)), [following]);
  const followingRows = useMemo(() => [
    ...following,
    ...(isKoc ? [] : recentlyUnfollowed.filter((person) => !followingIds.has(person.id))),
  ], [following, recentlyUnfollowed, followingIds, isKoc]);
  const meId = data?.me.id;
  const suggestions = useMemo(() => isKoc ? [] : (data?.creators ?? [])
    .filter((item) => !item.following && item.person.id !== meId && !recentlyUnfollowed.some((person) => person.id === item.person.id))
    .slice(0, 10), [data?.creators, meId, recentlyUnfollowed, isKoc]);

  if (social.error && social.data === undefined) return <ScreenError message={social.error instanceof Error ? social.error.message : t('Không thể tải danh sách.')} onRetry={() => void social.refetch()} />;
  if (!data) return <ScreenLoading variant="list" label={t('Đang tải danh sách…')} />;

  const rows = followingRows.filter((person) => matches(person, term));
  const openProfile = (person: SocialPerson) => router.push({ pathname: '/user/[id]', params: { id: person.id } });

  const toggleFollow = (person: SocialPerson) => {
    if (followingIds.has(person.id)) {
      showDialog(t('Bỏ theo dõi {0}?', personMention(person)), t('Bạn sẽ không còn thấy bài mới của họ trong mục KOL/KOC.'), [
        { text: t('Huỷ'), style: 'cancel' },
        {
          text: t('Bỏ theo dõi'), style: 'destructive', onPress: () => follow.mutate({ action: 'unfollow', targetId: person.id }, {
            onSuccess: () => setRecentlyUnfollowed((current) => current.some((item) => item.id === person.id) ? current : [...current, person]),
          })
        },
      ]);
    } else {
      follow.mutate({ action: 'follow', targetId: person.id });
    }
  };

  const title = t('Đang theo dõi');
  const emptyText = term
    ? { title: t('Không tìm thấy'), text: t('Thử tên hoặc username khác.') }
    : { title: t('Bạn chưa theo dõi ai') };

  return <>
    <Stack.Screen options={{ title: usernameHandle(data.me.username) ?? data.me.name }} />
    <KeyboardScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardDismissMode="on-drag"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md }}
      refreshControl={<RefreshControl refreshing={social.isRefetching} onRefresh={() => void social.refetch()} />}>
      <AppText variant="headline">{following.length} {title}</AppText>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.md, backgroundColor: colors.groupedBackground }}>
        <AppIcon name="search" size={18} color={colors.secondaryLabel} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t('Tìm theo tên hoặc @username')}
          placeholderTextColor={colors.secondaryLabel}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={t('Tìm trong {0}', title.toLowerCase())}
          style={{ flex: 1, fontSize: 16, color: colors.label, paddingVertical: spacing.sm }} />
        {search.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t('Xoá tìm kiếm')} hitSlop={10} onPress={() => setSearch('')}>
          <AppIcon name="close" size={16} color={colors.secondaryLabel} />
        </Pressable>}
      </View>

      {follow.error && <Notice tone="error" text={follow.error instanceof Error ? follow.error.message : t('Thao tác thất bại.')} />}

      {rows.length
        ? <View style={{ gap: spacing.xs }}>
          {rows.map((person) => <PersonRow
            key={person.id}
            person={person}
            onPress={() => openProfile(person)}
            action={<PillButton
              compactSize
              variant={followingIds.has(person.id) ? 'outline' : 'solid'}
              title={followingIds.has(person.id) ? t('Đang theo dõi') : t('Theo dõi')}
              loading={follow.pendingId === person.id}
              disabled={follow.isPending}
              onPress={() => toggleFollow(person)} />} />)}
        </View>
        : <GridEmpty icon="people" title={emptyText.title} text={emptyText.text} />}

      {!term && suggestions.length > 0 && <View style={{ gap: spacing.xs, marginTop: spacing.sm }}>
        <AppText variant="headline" style={{ marginBottom: spacing.xs }}>{t('Gợi ý cho bạn')}</AppText>
        {suggestions.map((item) => <PersonRow
          key={item.person.id}
          person={item.person}
          onPress={() => openProfile(item.person)}
          action={<PillButton compactSize title={t('Theo dõi')} loading={follow.pendingId === item.person.id} disabled={follow.isPending} onPress={() => follow.mutate({ action: 'follow', targetId: item.person.id })} />} />)}
      </View>}
    </KeyboardScrollView>
  </>;
}

function PersonRow({ person, subtitle, action, onPress }: {
  person: SocialPerson;
  subtitle?: string;
  action: ReactNode;
  onPress: () => void;
}) {
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4, paddingVertical: spacing.xs + 2 }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Xem hồ sơ {0}', person.name)} onPress={onPress} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm + 4 }}>
      <ProfileAvatar path={person.avatar} size={50} />
      <View style={{ flex: 1, gap: 1 }}>
        <PersonName person={person} variant="body" />
        {(subtitle ?? usernameHandle(person.username)) && <AppText variant="subhead" numberOfLines={1}>{subtitle ?? usernameHandle(person.username)}</AppText>}
      </View>
    </Pressable>
    {action}
  </View>;
}
