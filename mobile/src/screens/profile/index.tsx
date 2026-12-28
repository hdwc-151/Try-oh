import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { type Href, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AvatarViewer } from '@/components/avatar-viewer';
import { AppIcon } from '@/components/icon';
import { NotificationBell } from '@/components/notification-bell';
import { KocWishlist } from '@/components/koc-wishlist';
import { ProfileFeed } from '@/components/profile-feed';
import { GridEmpty, ImageGrid, PersonName, ProfileAvatar, ProfileStat, UnderlineTabs } from '@/components/profile-ui';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource, webBaseUrl } from '@/services/api-client';
import { imageUploadFile, shrinkForUpload } from '@/services/image-upload';
import { kocKeys } from '@/services/koc-api';
import { useChromeScroll } from '@/providers/chrome-provider';
import { spacing, useBrandColors, useColors } from '@/theme';
import type { PageResponse, PlanSnapshot, SavedOutfit, SocialSnapshot } from '@/types/api';
import { useFeature } from '@/hooks/use-feature-flags';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';
import { showDialog } from '@/components/app-dialog';

const AVATAR_SIZE = 86;
const PAGE_SIZE = 60;

type AvatarSource = 'library' | 'camera';
type ProfileTab = 'posts' | 'outfits' | 'wishlist';

const profileTabs = [
  { value: 'posts', label: t('Bài đăng') },
  { value: 'outfits', label: 'Outfits' },
  { value: 'wishlist', label: t('Muốn mua') },
] as const satisfies readonly { value: ProfileTab; label: string }[];

/**
 * Trang cá nhân là nơi trưng bày: "Bài đăng" (bình chọn, ảnh đã đăng) và "Outfits" (chỉ outfit đã chia sẻ).
 * "Muốn mua" là sản phẩm đã lưu từ bài KOC, chỉ chủ tài khoản thấy.
 * Tủ đồ và toàn bộ outfit được quản lý ở Trang chủ và tab Outfit; sửa hồ sơ nằm trong Cài đặt (nút bánh răng).
 */
export function ProfileScreen() {
  const colors = useColors();
  // Cuộn xuống thu thanh tab, cuộn lên thì hiện lại.
  const onChromeScroll = useChromeScroll();
  const auth = useAuth();
  // "Muốn mua" là sản phẩm lưu từ bài KOC: ẩn khi cờ KOC tắt.
  const kocEnabled = useFeature('koc');
  // Admin tắt "Mạng xã hội": trang Cá nhân chỉ còn ảnh, tên và gói (không bài đăng, bạn bè, theo dõi).
  const socialOn = useFeature('social');
  const visibleProfileTabs = profileTabs.filter((item) => item.value !== 'wishlist' || kocEnabled);
  const brand = useBrandColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [viewerOpen, setViewerOpen] = useState(false);
  const [tab, setTab] = useState<ProfileTab>('posts');
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const outfits = useInfiniteQuery({
    queryKey: ['saved-outfits', 'profile'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<SavedOutfit>>(`/api/generations/outfits?limit=${PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (page) => page.nextOffset,
  });
  const outfitItems = useMemo(() => outfits.data?.pages.flatMap((page) => page.items) ?? [], [outfits.data?.pages]);

  const uploadAvatar = useMutation({
    mutationFn: async (source: AvatarSource) => {
      const permission = source === 'camera'
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        throw new Error(source === 'camera'
          ? t('Cần quyền dùng camera để chụp ảnh đại diện. Hãy bật trong Cài đặt của máy.')
          : t('Cần quyền truy cập thư viện ảnh để đổi ảnh đại diện.'));
      }
      const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.85 };
      const picked = source === 'camera'
        ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.front })
        : await ImagePicker.launchImageLibraryAsync(options);
      if (picked.canceled) return null;
      const form = new FormData();
      form.append('avatar', imageUploadFile(await shrinkForUpload(picked.assets[0]), 'avatar.jpg'));
      return apiRequest<SocialSnapshot>('/api/social/avatar', { method: 'POST', body: form });
    },
    onSuccess: (snapshot) => {
      if (snapshot) void storeSocialSnapshot(queryClient, snapshot);
    },
  });
  const deleteAvatar = useMutation({
    mutationFn: () => apiRequest<SocialSnapshot>('/api/social/avatar', { method: 'DELETE' }),
    onSuccess: (snapshot) => storeSocialSnapshot(queryClient, snapshot),
  });

  const loadError = (plans.data === undefined ? plans.error : null) ?? (social.data === undefined ? social.error : null);
  // Lỗi tải hồ sơ vẫn giữ nút cài đặt (đăng xuất, đổi tài khoản) như khi còn thanh tiêu đề.
  if (loadError) return <View style={{ flex: 1 }}>
    <ProfileTopBar/>
    <ScreenError message={loadError instanceof Error ? loadError.message : t('Không thể tải hồ sơ.')} onRetry={() => { void plans.refetch(); void social.refetch(); }}/>
  </View>;
  if (plans.data === undefined || social.data === undefined) return <ScreenLoading variant="cards" label={t('Đang tải hồ sơ…')}/>;

  const me = social.data.me;
  const isCreator = Boolean(me.creator);
  const emailName = auth.user?.email?.split('@')[0];
  const name = me.name || String(auth.user?.user_metadata.display_name ?? emailName ?? t('Người dùng'));
  const avatarSource = me.avatar ? protectedImageSource(me.avatar, auth.session?.access_token) : undefined;
  const profileLink = me.inviteCode ? webBaseUrl + '/ban-be?invite=' + encodeURIComponent(me.inviteCode) : null;
  const busy = uploadAvatar.isPending || deleteAvatar.isPending;
  const avatarError = uploadAvatar.error ?? deleteAvatar.error;
  // Outfit chỉ lên trang cá nhân khi đã chia sẻ (bạn bè / nhóm); outfit riêng tư vẫn ở tab Outfit.
  const policies = social.data.policies ?? [];
  const sharedOutfits = outfitItems.filter((item) => (policies.find((policy) => policy.outfitId === item.id)?.visibility ?? me.defaultVisibility) !== 'private');
  const myPolls = social.data.polls.filter((poll) => poll.owner.id === me.id);
  const myPosts = [...(social.data.creatorFeed ?? []), ...(social.data.posts ?? [])].filter((post, index, list) => post.owner.id === me.id && list.findIndex((item) => item.id === post.id) === index);
  const postCount = myPolls.length + myPosts.filter((post) => post.imageUrls.length > 0).length;

  const refreshing = social.isRefetching || outfits.isRefetching;
  const refresh = () => {
    void social.refetch(); void outfits.refetch(); void plans.refetch();
    if (tab === 'wishlist') void queryClient.invalidateQueries({ queryKey: kocKeys.wishlist });
  };
  const loadMoreOnScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (tab !== 'outfits') return;
    const { layoutMeasurement, contentOffset, contentSize } = event.nativeEvent;
    if (layoutMeasurement.height + contentOffset.y < contentSize.height - 600) return;
    if (outfits.hasNextPage && !outfits.isFetchingNextPage) void outfits.fetchNextPage();
  };
  const openTryOn = () => router.navigate('/(tabs)/home');

  return <ScrollView
    contentInsetAdjustmentBehavior="automatic"
    style={{ backgroundColor: colors.background }}
    contentContainerStyle={{ paddingBottom: spacing.xxl }}
    scrollEventThrottle={16}
    onScroll={(event) => { onChromeScroll(event); loadMoreOnScroll(event); }}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh}/>}>
    <ProfileTopBar/>
    {/* Ảnh đại diện, tên và số bài đăng căn giữa (theo bản vẽ Figma). */}
    <Animated.View entering={FadeIn.duration(220)} style={{ paddingHorizontal: spacing.md, gap: spacing.sm, alignItems: 'center' }}>
      <PressableScale
        accessibilityRole="imagebutton"
        accessibilityLabel={t('Ảnh đại diện')}
        accessibilityHint={t('Mở để xem, đổi ảnh đại diện hoặc lấy mã QR')}
        scaleTo={0.92}
        onPress={() => setViewerOpen(true)}>
        <ProfileAvatar path={me.avatar} size={AVATAR_SIZE}/>
        <View pointerEvents="none" style={{ position: 'absolute', right: -2, bottom: -2, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: 2, borderColor: colors.background }}>
          <AppIcon name="edit" size={12} color={colors.onBrand}/>
        </View>
      </PressableScale>

      <PersonName person={{ name, creator: isCreator }}/>

      {socialOn && <ProfileStat align="center" value={postCount} label={t('Bài đăng')} onPress={() => setTab('posts')}/>}

      {/* Không hiện chip vai trò/gói (giống web); gói đăng ký vào từ Cài đặt. */}

    </Animated.View>

    {socialOn && <>
    <View style={{ marginTop: spacing.md, marginBottom: spacing.sm }}>
      <UnderlineTabs options={visibleProfileTabs} value={tab} onChange={setTab}/>
    </View>

    {tab === 'wishlist'
      ? <KocWishlist onExplore={() => router.navigate({ pathname: '/(tabs)/friends', params: { mode: 'inspiration' } } as Href)}/>
      : tab === 'posts'
      ? <ProfileFeed
          polls={myPolls}
          posts={myPosts}
          viewerId={me.id}
          emptyText={t('Chưa có bài đăng nào.')}/>
      : outfits.error
        ? <View style={{ padding: spacing.md, gap: spacing.sm }}>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>{outfits.error instanceof Error ? outfits.error.message : t('Không thể tải outfit.')}</AppText>
            <AppButton title={t('Thử lại')} variant="secondary" onPress={() => void outfits.refetch()}/>
          </View>
        : outfits.data === undefined
          ? <ActivityIndicator style={{ marginTop: spacing.xl }} color={brand.primary as string}/>
          : sharedOutfits.length
            ? <View style={{ gap: spacing.sm }}>
                <ImageGrid fit="cover" aspectRatio={3 / 4} items={sharedOutfits.map((item) => ({ key: item.id, path: item.frontImageUrl, title: 'Outfit' }))}/>
                <Pressable accessibilityRole="button" onPress={() => router.push('/favorites')} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.xs }}>
                  <AppText variant="caption" style={{ textAlign: 'center' }}>{t('Chỉ hiện outfit đã chia sẻ.')}{' '}<AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Quản lý quyền xem')}</AppText></AppText>
                </Pressable>
              </View>
            : <View style={{ paddingHorizontal: spacing.md, gap: spacing.sm }}>
                <GridEmpty
                  icon="hanger"
                  title={outfitItems.length ? t('Chưa chia sẻ outfit nào') : t('Chưa có outfit nào')}
                  text={outfitItems.length
                    ? t('Outfit đang ở chế độ riêng tư.')
                    : t('Chưa có outfit được chia sẻ.')}/>
                {outfitItems.length
                  ? <AppButton title={t('Mở tab Outfit')} variant="secondary" onPress={() => router.push('/favorites')}/>
                  : <AppButton title={t('Tạo outfit đầu tiên')} onPress={openTryOn}/>}
              </View>}
    {tab === 'outfits' && outfits.isFetchingNextPage && <ActivityIndicator style={{ marginVertical: spacing.md }} color={brand.primary as string}/>}
    </>}

    <AvatarViewer
      visible={viewerOpen}
      avatar={avatarSource}
      name={name}
      username={me.username}
      profileLink={profileLink}
      busy={busy}
      error={avatarError ? (avatarError instanceof Error ? avatarError.message : t('Không thể cập nhật ảnh đại diện.')) : null}
      onClose={() => { setViewerOpen(false); uploadAvatar.reset(); deleteAvatar.reset(); }}
      onPickLibrary={() => { deleteAvatar.reset(); uploadAvatar.mutate('library'); }}
      onTakePhoto={() => { deleteAvatar.reset(); uploadAvatar.mutate('camera'); }}
      onDelete={() => showDialog(t('Xóa ảnh đại diện?'), t('Trang cá nhân dùng ảnh mặc định.'), [
        { text: t('Huỷ'), style: 'cancel' },
        { text: t('Xóa'), style: 'destructive', onPress: () => { uploadAvatar.reset(); deleteAvatar.mutate(); } },
      ])}
    />
  </ScrollView>;
}

/** Đầu trang Cá nhân: chuông thông báo và nút cài đặt ở góc phải (không còn thanh tiêu đề). */
function ProfileTopBar() {
  const brand = useBrandColors();
  const router = useRouter();
  return <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.sm }}>
    <NotificationBell/>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t('Cài đặt tài khoản')}
      hitSlop={8}
      onPress={() => router.push('/settings')}
      style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <AppIcon name="gear" size={24} color={brand.primary}/>
    </Pressable>
  </View>;
}
