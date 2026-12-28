import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, TextInput, View } from 'react-native';
import { useEffect, useState, type ReactElement } from 'react';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';

import { confirmFriendship } from '@/components/friend-history-toggle';
import { InspirationFeed } from '@/components/inspiration-feed';
import { SocialFeed } from '@/components/social-feed';
import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { haptic } from '@/services/haptics';
import { ScreenError } from '@/components/screen-state';
import { SegmentedControl } from '@/components/segmented-control';
import { ListSkeleton } from '@/components/skeleton';
import { useIsKoc } from '@/hooks/use-account-role';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialPerson, SocialSnapshot } from '@/types/api';
import { useChromeScroll } from '@/providers/chrome-provider';
import { usernameHandle } from '../../../../src/shared/social/username';
import { useFeature } from '@/hooks/use-feature-flags';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';

type SocialAction = {
  action: 'request' | 'request-response';
  body: Record<string, unknown>;
};

type ExploreMode = 'feed' | 'friends' | 'inspiration';
const FEED_OPTION = { value: 'feed', label: t('Bảng tin') } as const;
const FRIENDS_OPTION = { value: 'friends', label: t('Bạn bè') } as const;
const INSPIRATION_OPTION = { value: 'inspiration', label: t('Cảm hứng') } as const;
// "Cảm hứng" (bài KOC) chỉ có khi luồng KOC đã bật.

/**
 * Tab Khám phá: công tắc "Bảng tin" (bài đăng và bình chọn của bạn bè) | "Bạn bè" (tìm, lời mời,
 * danh sách bạn) | "Cảm hứng" (bài đã duyệt của KOC, khi luồng KOC bật).
 * Công tắc nằm đầu mỗi danh sách để tiêu đề lớn vẫn thu gọn khi cuộn.
 */
export function FriendsScreen() {
  const [mode, setMode] = useState<ExploreMode>('feed');
  // Mở thẳng một chế độ từ màn khác: router.navigate({ pathname: '/(tabs)/friends', params: { mode: 'inspiration' } }).
  const params = useLocalSearchParams<{ mode?: string }>();
  const kocEnabled = useFeature('koc');
  const socialOn = useFeature('social');
  const requested = (params.mode === 'inspiration' && kocEnabled) || params.mode === 'friends' || params.mode === 'feed' ? params.mode : null;
  const [applied, setApplied] = useState<ExploreMode | null>(null);
  if (requested !== applied) {
    setApplied(requested);
    if (requested) setMode(requested);
  }
  useEffect(() => {
    if (requested) router.setParams({ mode: undefined });
  }, [requested]);
  // Mở thẳng tab bằng đường dẫn khi "Mạng xã hội" đang tắt: về Thử đồ AI.
  if (!socialOn) return <Redirect href="/(tabs)/home"/>;
  const options = kocEnabled ? [FEED_OPTION, FRIENDS_OPTION, INSPIRATION_OPTION] : [FEED_OPTION, FRIENDS_OPTION];
  const header = <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm }}>
    <SegmentedControl
      options={options}
      value={mode}
      onChange={(next) => { if (next !== mode) haptic.select(); setMode(next); }}
      stretch/>
  </View>;
  if (mode === 'inspiration' && kocEnabled) return <InspirationFeed header={header}/>;
  return mode === 'friends' ? <FriendsPane header={header}/> : <SocialFeed header={header}/>;
}

function FriendsPane({ header }: { header: ReactElement }) {
  const colors = useColors();
  const brand = useBrandColors();
  // Cuộn xuống thu thanh tab, cuộn lên thì hiện lại.
  const onChromeScroll = useChromeScroll();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  // KOL/KOC không kết bạn: không gửi, không nhận lời mời (vẫn từ chối / huỷ được lời mời cũ).
  const isKoc = useIsKoc();
  const [search, setSearch] = useState('');
  // L28: giữ dấu "@" khi gửi lên máy chủ (chỉ tìm theo username); chỉ bỏ nó khi đếm số ký tự.
  const rawSearch = search.trim();
  const typedSearch = rawSearch.replace(/^@/, '').trim();
  // Chờ người dùng ngừng gõ rồi mới gọi máy chủ, thay vì một request cho mỗi ký tự.
  const normalizedSearch = useDebouncedValue(rawSearch, 300);
  const normalizedTerm = normalizedSearch.replace(/^@/, '').trim();

  const query = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
  });
  const searchQuery = useQuery({
    queryKey: ['social-search', normalizedSearch],
    queryFn: () => apiRequest<SocialPerson[]>('/api/social/search?q=' + encodeURIComponent(normalizedSearch)),
    enabled: normalizedTerm.length >= 2,
    // Giữ kết quả cũ trong lúc tải kết quả mới, danh sách không nháy trống.
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const searching = typedSearch.length >= 2 && (rawSearch !== normalizedSearch || searchQuery.isFetching);
  const showResults = typedSearch.length >= 2;
  const action = useMutation({
    mutationFn: ({ action: actionName, body }: SocialAction) => apiRequest<SocialSnapshot>('/api/social/' + actionName, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
    onSuccess: (snapshot) => {
      void storeSocialSnapshot(queryClient, snapshot);
      void queryClient.invalidateQueries({ queryKey: ['social-search'] });
    },
  });
  // Chỉ hàng đang thao tác hiện vòng quay; các hàng khác vẫn bấm được.
  // So theo lời mời / người đang thao tác (bỏ qua sharePast15d chọn trong hộp hỏi).
  const busyKey = (body?: Record<string, unknown>) => body ? String(body.id ?? body.targetId) + ':' + String(body.decision ?? 'request') : null;
  const pendingKey = action.isPending ? busyKey(action.variables?.body) : null;
  const isBusy = (body: Record<string, unknown>) => pendingKey === busyKey(body);

  if (query.data === undefined) return <KeyboardScrollView
    contentInsetAdjustmentBehavior="automatic"
    scrollEventThrottle={16}
    onScroll={onChromeScroll}
    contentContainerStyle={{ flexGrow: 1, paddingBottom: spacing.xxl, gap: spacing.md }}>
    {header}
    {query.error
      ? <ScreenError message={query.error instanceof Error ? query.error.message : t('Không thể tải bạn bè.')} onRetry={() => void query.refetch()}/>
      : <View accessibilityRole="progressbar" accessibilityLabel={t('Đang tải bạn bè…')} style={{ paddingHorizontal: spacing.md }}><ListSkeleton/></View>}
  </KeyboardScrollView>;

  const data = query.data;
  const act = (actionName: SocialAction['action'], body: Record<string, unknown>) => {
    action.mutate({ action: actionName, body });
  };
  // T12: chấp nhận / gửi lời mời thì hỏi kèm nút gạt "cho bạn mới xem bài 15 ngày trước khi kết bạn".
  const respond = (id: string, decision: 'accept' | 'decline' | 'cancel', person?: SocialPerson) => {
    const body = { id, decision };
    const onPress = decision === 'accept'
      ? () => confirmFriendship(t('Chấp nhận lời mời của {0}?', person?.name ?? ''), t('Chấp nhận'), (sharePast15d) => act('request-response', { ...body, sharePast15d }))
      : () => act('request-response', body);
    return { busy: isBusy(body), disabled: action.isPending, onPress };
  };

  const openProfile = (person: SocialPerson) => router.push({ pathname: '/user/[id]', params: { id: person.id } });

  return (
    <KeyboardScrollView
      contentInsetAdjustmentBehavior="automatic"
      scrollEventThrottle={16}
      onScroll={onChromeScroll}
      keyboardShouldPersistTaps="handled"
      refreshControl={<RefreshControl refreshing={query.isRefetching} onRefresh={() => void query.refetch()} tintColor={brand.primary}/>}
      contentContainerStyle={{ paddingBottom: spacing.xxl, gap: spacing.md }}>
      {header}
      <View style={{ paddingHorizontal: spacing.md, gap: spacing.md }}>
      {/* T13: lỗi thao tác hiện ngay đầu danh sách, bấm để tắt (không còn nằm cuối trang). */}
      {action.error && <Notice tone="error" text={action.error instanceof Error ? action.error.message : t('Không thể thực hiện thao tác.')} onDismiss={() => action.reset()}/>}
      {/* Ô tìm chỉ trả về bạn đã kết bạn (máy chủ lọc). KOC không kết bạn nên ẩn khi chưa có bạn. */}
      {(!isKoc || data.friends.length > 0) && <Section title={t('Tìm bạn bè')}>
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <TextInput
            accessibilityLabel={t('Tìm trong bạn bè theo tên hoặc username')}
            value={search}
            onChangeText={setSearch}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={50}
            placeholder={t('Tên hoặc @username')}
            placeholderTextColor={colors.secondaryLabel}
            style={{
              flex: 1,
              minHeight: 48,
              paddingHorizontal: spacing.md,
              borderWidth: 1,
              borderColor: colors.separator,
              borderRadius: radius.lg,
              color: colors.label,
              backgroundColor: colors.surface,
              fontSize: 16,
            }}
          />
          {search.length > 0
            ? <SmallAction label={t('Xoá')} secondary onPress={() => setSearch('')}/>
            : !isKoc && <PressableScale
                accessibilityRole="button"
                accessibilityLabel={t('Quét mã QR để kết bạn')}
                onPress={() => { haptic.select(); router.push('/scan'); }}
                scaleTo={0.94}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.lg, backgroundColor: brand.primary }}>
                <AppIcon name="qr" size={22} color={colors.onBrand}/>
              </PressableScale>}
        </View>
        {typedSearch.length === 1 && <AppText variant="caption">{t('Nhập ít nhất 2 ký tự để tìm.')}</AppText>}
        {searching && !searchQuery.data && <View style={{ padding: spacing.md, alignItems: 'center' }}><ActivityIndicator color={colors.label}/></View>}
        {showResults && searchQuery.error && <Notice tone="error" text={searchQuery.error instanceof Error ? searchQuery.error.message : t('Không thể tìm bạn lúc này.')} />}
        {showResults && !searching && searchQuery.data?.length === 0 && (
          <Animated.View entering={FadeIn.duration(180)} style={{ paddingVertical: spacing.md, alignItems: 'center' }}><AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Không có bạn bè nào khớp. Muốn kết bạn mới, quét hoặc chia sẻ mã QR.')}</AppText></Animated.View>
        )}
        {showResults && <View style={{ opacity: searching && searchQuery.data ? 0.55 : 1 }}>
          {searchQuery.data?.map((person) => (
            <Animated.View key={person.id} entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
              <PersonRow person={person} accessToken={session?.access_token} onPress={() => openProfile(person)}/>
            </Animated.View>
          ))}
        </View>}
      </Section>}

      {data.incoming.length > 0 && (
        <Section title={t('Lời mời đã nhận · ') + data.incoming.length}>
          {data.incoming.map((request) => (
            <Animated.View key={request.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(200)}>
              <PersonRow
                person={request.from}
                onPress={() => openProfile(request.from)}
                accessToken={session?.access_token}
                action={<View style={{ flexDirection: 'row', gap: spacing.xs }}>
                  {!isKoc && !request.from.koc && <SmallAction label={t('Nhận')} {...respond(request.id, 'accept', request.from)}/>}
                  <SmallAction label={t('Từ chối')} secondary {...respond(request.id, 'decline')}/>
                </View>}
              />
            </Animated.View>
          ))}
        </Section>
      )}

      {data.outgoing.length > 0 && (
        <Section title={t('Lời mời đã gửi · ') + data.outgoing.length}>
          {data.outgoing.map((request) => (
            <Animated.View key={request.id} entering={FadeIn.duration(200)} exiting={FadeOut.duration(150)} layout={LinearTransition.duration(200)}>
              <PersonRow
                person={request.to}
                onPress={() => openProfile(request.to)}
                accessToken={session?.access_token}
                action={<SmallAction label={t('Huỷ')} secondary {...respond(request.id, 'cancel')}/>}
              />
            </Animated.View>
          ))}
        </Section>
      )}

      {(!isKoc || data.friends.length > 0) && <Section title={t('Bạn bè · ') + data.friends.length}>
        {data.friends.length === 0
          ? <View style={{ minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: spacing.sm }}>
            <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
              <AppIcon name="people" size={26} color={brand.accent}/>
            </View>
            <AppText variant="headline">{t('Chưa có bạn bè')}</AppText>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Quét hoặc chia sẻ mã QR để kết bạn.')}</AppText>
          </View>
          : data.friends.map((person) => <Animated.View key={person.id} entering={FadeIn.duration(200)} layout={LinearTransition.duration(200)}><PersonRow person={person} accessToken={session?.access_token} onPress={() => openProfile(person)}/></Animated.View>)}
      </Section>}

      </View>
    </KeyboardScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const colors = useColors();
  return <View style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }}>
    <AppText variant="headline">{title}</AppText>
    {children}
  </View>;
}

function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[words.length - 1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

function PersonRow({ person, accessToken, action, onPress }: { person: SocialPerson; accessToken?: string; action?: React.ReactNode; onPress?: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Xem trang cá nhân ') + person.name} disabled={!onPress} onPress={onPress} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
    {person.avatar
      ? <Image source={protectedImageSource(person.avatar, accessToken, 160)} recyclingKey={person.id} style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.groupedBackground }} contentFit="cover" transition={200}/>
      : <View accessibilityElementsHidden style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
          <AppText selectable={false} variant="headline" style={{ fontSize: 16, color: brand.primary }}>{initials(person.name)}</AppText>
        </View>}
    <View style={{ flex: 1, minWidth: 0 }}>
      <AppText variant="headline" numberOfLines={1}>{person.name}</AppText>
      {usernameHandle(person.username) && <AppText variant="caption" numberOfLines={1}>{usernameHandle(person.username)}</AppText>}
    </View>
    </Pressable>
    {action}
  </View>;
}

function SmallAction({ label, onPress, secondary = false, busy = false, disabled = false }: { label: string; onPress: () => void; secondary?: boolean; busy?: boolean; disabled?: boolean }) {
  const colors = useColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ busy, disabled: busy || disabled }}
    disabled={busy || disabled}
    onPress={() => { haptic.light(); onPress(); }}
    scaleTo={0.94}
    style={{
      minHeight: 38,
      minWidth: 64,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.md,
      borderWidth: secondary ? 1 : 0,
      borderColor: colors.separator,
      borderRadius: radius.full,
      backgroundColor: secondary ? colors.surface : colors.label,
      opacity: disabled && !busy ? 0.5 : 1,
    }}>
    {busy
      ? <ActivityIndicator size="small" color={secondary ? colors.label : colors.onBrand}/>
      : <AppText selectable={false} variant="caption" style={{ color: secondary ? colors.label : colors.onBrand, fontWeight: '800' }}>{label}</AppText>}
  </PressableScale>;
}
