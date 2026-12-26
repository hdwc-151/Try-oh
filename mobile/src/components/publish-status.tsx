import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, AppState, Pressable, View } from 'react-native';
import Animated, { FadeInDown, FadeOut } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { haptic } from '@/services/haptics';
import {
  dismissPublishing,
  onPublished,
  resumePublishing,
  retryInterruptedPublishing,
  retryPublishing,
  usePublishEntries,
  type PublishEntry,
} from '@/services/publish-queue';
import { storeSocialSnapshot } from '@/services/social-cache';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { t } from '@/i18n';

const DONE_VISIBLE_MS = 5_000;
/** Chiều cao thanh tab (app-tabs.tsx), để thẻ nằm phía trên. */
const TAB_BAR_HEIGHT = 64;

/** Trạng thái bài đang đăng, nổi trên mọi màn. Đặt một lần ở gốc app. */
export function PublishStatus({ userId }: { userId: string }) {
  const entries = usePublishEntries();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  useEffect(() => { void resumePublishing(userId); }, [userId]);
  useEffect(() => onPublished((snapshot) => {
    haptic.success();
    void storeSocialSnapshot(queryClient, snapshot);
  }), [queryClient]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => { if (state === 'active') retryInterruptedPublishing(); });
    return () => subscription.remove();
  }, []);
  if (!entries.length) return null;
  return <View pointerEvents="box-none" style={{ position: 'absolute', left: spacing.md, right: spacing.md, bottom: insets.bottom + TAB_BAR_HEIGHT + spacing.sm, gap: spacing.xs }}>
    {entries.map((entry) => <PublishCard key={entry.job.id} entry={entry}/>)}
  </View>;
}

function PublishCard({ entry: { job, status, error } }: { entry: PublishEntry }) {
  const colors = useColors();
  const brand = useBrandColors();
  const poll = job.kind === 'poll';
  const preview = 'photos' in job ? job.photos[0]?.uri : undefined;
  useEffect(() => {
    if (status !== 'done') return;
    const timer = setTimeout(() => dismissPublishing(job.id), DONE_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [status, job.id]);

  const title = status === 'sending'
    ? poll ? t('Đang tạo bình chọn…') : t('Đang đăng bài…')
    : status === 'done'
      ? poll ? t('Đã tạo bình chọn') : t('Đã đăng bài')
      : poll ? t('Chưa tạo được bình chọn') : t('Chưa đăng được bài');
  const view = () => {
    dismissPublishing(job.id);
    if (poll) router.navigate('/polls');
    else router.navigate({ pathname: '/(tabs)/friends', params: { mode: 'feed' } });
  };
  return <Animated.View
    entering={FadeInDown.duration(220)}
    exiting={FadeOut.duration(160)}
    accessibilityRole={status === 'failed' ? 'alert' : 'text'}
    accessibilityLiveRegion="polite"
    // Đang gửi thì thẻ thu gọn để không che nút ở cuối màn.
    style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: status === 'sending' ? 'center' : 'stretch', padding: spacing.sm, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, boxShadow: '0 8px 24px rgba(20, 26, 60, 0.18)' }}>
    {preview ? <Image source={{ uri: preview }} style={{ width: 36, height: 36, borderRadius: radius.sm }} contentFit="cover"/> : null}
    {status === 'sending'
      ? <ActivityIndicator color={brand.primary}/>
      : <AppIcon name={status === 'done' ? 'check' : 'close'} size={18} color={status === 'done' ? colors.success : colors.destructive}/>}
    <View style={{ flexShrink: 1, flexGrow: status === 'sending' ? 0 : 1 }}>
      <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>{title}</AppText>
      {status === 'failed' && error ? <AppText variant="caption">{error}</AppText> : null}
    </View>
    {status === 'done' && <CardButton label={t('Xem')} onPress={view}/>}
    {status === 'failed' && <CardButton label={t('Thử lại')} onPress={() => retryPublishing(job.id)}/>}
    {status === 'failed' && <Pressable accessibilityRole="button" accessibilityLabel={t('Bỏ bài này')} hitSlop={8} onPress={() => dismissPublishing(job.id)} style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
      <AppIcon name="trash" size={16} color={colors.secondaryLabel}/>
    </Pressable>}
  </Animated.View>;
}

function CardButton({ label, onPress }: { label: string; onPress: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.full, backgroundColor: brand.primary }}>
    <AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700' }}>{label}</AppText>
  </Pressable>;
}
