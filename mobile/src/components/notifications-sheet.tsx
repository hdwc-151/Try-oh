import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppIcon, type AppIconName } from '@/components/icon';
import { Notice } from '@/components/notice';
import { apiRequest } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialNotification, SocialSnapshot } from '@/types/api';
import { appLocale, t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';
import { showDialog } from '@/components/app-dialog';

/**
 * Thông báo duyệt bài/sản phẩm KOC (kể cả bài tạm ẩn vì nhiều người báo sai sản phẩm):
 * app chưa có KOC Studio nên bấm vào chỉ đánh dấu đã đọc rồi đóng.
 */
function isReviewKind(kind: SocialNotification['kind']) {
  return kind === 'koc-post-approved' || kind === 'koc-post-rejected' || kind === 'product-approved' || kind === 'product-rejected' || kind === 'koc-post-report-hidden';
}

function notificationIcon(kind: SocialNotification['kind']): AppIconName {
  if (kind === 'request') return 'people';
  if (kind === 'koc-post-approved' || kind === 'product-approved') return 'verified';
  if (kind === 'koc-post-rejected' || kind === 'product-rejected') return 'close';
  if (kind === 'koc-post-report-hidden') return 'shield';
  return 'bell';
}

export function timeAgo(timestamp: number, now = Date.now()) {
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 60) return t('Vừa xong');
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return minutes + t(' phút trước');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + t(' giờ trước');
  const days = Math.round(hours / 24);
  if (days < 7) return days + t(' ngày trước');
  return new Date(timestamp).toLocaleDateString(appLocale());
}

/**
 * Danh sách thông báo mở từ chuông ở Trang chủ. Lời mời kết bạn mở mục Bạn bè (nơi có lời mời đã nhận);
 * bình chọn và kết quả mở đúng bình chọn đó trên màn bình chọn (lối vào chính để quẹt chọn giúp bạn bè).
 */
export function NotificationsSheet({ visible, notifications, onClose, onOpenFriends, onOpenPolls }: {
  visible: boolean;
  notifications: SocialNotification[];
  onClose: () => void;
  onOpenFriends: () => void;
  /** `pollId`: bình chọn của thông báo (id đích của thông báo bình chọn/kết quả), mở đúng bình chọn đó. */
  onOpenPolls: (pollId?: string) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const unread = notifications.filter((item) => !item.read).length;
  // Không truyền id: đánh dấu đã đọc hết. Có id: chỉ thông báo vừa bấm (máy chủ hỗ trợ cả hai).
  const markRead = useMutation({
    mutationFn: (id?: string) => apiRequest<SocialSnapshot>('/api/social/notification-read', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : {}),
    }),
    onMutate: async (id?: string) => {
      await queryClient.cancelQueries({ queryKey: ['social'] });
      const previous = queryClient.getQueryData<SocialSnapshot>(['social']);
      if (previous) queryClient.setQueryData<SocialSnapshot>(['social'], { ...previous, notifications: previous.notifications.map((item) => (!id || item.id === id ? { ...item, read: true } : item)) });
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(['social'], context.previous);
    },
    onSuccess: (snapshot) => storeSocialSnapshot(queryClient, snapshot),
  });
  // Không truyền id: xoá hết thông báo. Có id: chỉ thông báo đó. Máy chủ chỉ xoá thông báo của chính mình.
  const remove = useMutation({
    mutationFn: (id?: string) => apiRequest<SocialSnapshot>('/api/social/notification-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(id ? { id } : {}),
    }),
    onMutate: async (id?: string) => {
      await queryClient.cancelQueries({ queryKey: ['social'] });
      const previous = queryClient.getQueryData<SocialSnapshot>(['social']);
      if (previous) queryClient.setQueryData<SocialSnapshot>(['social'], { ...previous, notifications: id ? previous.notifications.filter((item) => item.id !== id) : [] });
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(['social'], context.previous);
    },
    onSuccess: (snapshot) => storeSocialSnapshot(queryClient, snapshot),
  });
  const confirmRemoveAll = () => showDialog(t('Xoá tất cả thông báo?'), undefined, [
    { text: t('Huỷ'), style: 'cancel' },
    { text: t('Xoá'), style: 'destructive', onPress: () => remove.mutate(undefined) },
  ]);

  return <BottomSheet visible={visible} title={unread ? t('Thông báo · ') + unread + t(' mới') : t('Thông báo')} onClose={onClose} onClosed={() => { markRead.reset(); remove.reset(); }}>
    {notifications.length === 0
      ? <View style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xl }}>
          <View style={{ width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.secondary }}>
            <AppIcon name="bell" size={26} color={brand.accent}/>
          </View>
          <AppText variant="headline">{t('Chưa có thông báo')}</AppText>
          <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Lời mời kết bạn và bình chọn outfit sẽ hiện ở đây.')}</AppText>
        </View>
      : <View style={{ borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.surface }}>
          {notifications.map((item, index) => <Animated.View key={item.id} entering={FadeIn.duration(200).delay(Math.min(index, 8) * 25)}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={(item.read ? '' : t('Chưa đọc. ')) + item.text}
              onPress={() => {
                // Bấm vào một thông báo là đã đọc nó, không cần bấm "Đánh dấu đã đọc hết".
                if (!item.read) markRead.mutate(item.id);
                if (isReviewKind(item.kind)) onClose();
                else if (item.kind === 'request') onOpenFriends();
                else onOpenPolls(item.targetId || undefined);
              }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.separator, backgroundColor: pressed ? colors.groupedBackground : 'transparent' })}>
              <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: item.read ? colors.groupedBackground : brand.secondary }}>
                <AppIcon name={notificationIcon(item.kind)} size={20} color={item.read ? colors.secondaryLabel : brand.accent}/>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="body" style={{ fontWeight: item.read ? '400' : '700' }}>{item.text}</AppText>
                <AppText variant="caption">{timeAgo(item.createdAt)}</AppText>
              </View>
              {!item.read && <View accessibilityElementsHidden style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: brand.sparkle }}/>}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('Xoá thông báo')}
                hitSlop={8}
                onPress={() => remove.mutate(item.id)}
                style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}>
                <AppIcon name="close" size={16} color={colors.secondaryLabel}/>
              </Pressable>
            </Pressable>
          </Animated.View>)}
        </View>}
    {markRead.error && <Notice tone="error" text={t('Không thể đánh dấu đã đọc. Vui lòng thử lại.')}/>}
    {remove.error && <Notice tone="error" text={t('Không thể xoá thông báo. Vui lòng thử lại.')}/>}
    {unread > 0 && <AppButton title={t('Đánh dấu đã đọc hết')} icon="check" variant="secondary" loading={markRead.isPending} onPress={() => markRead.mutate(undefined)}/>}
    {notifications.length > 0 && <AppButton title={t('Xoá tất cả')} icon="trash" variant="secondary" loading={remove.isPending} onPress={confirmRemoveAll}/>}
  </BottomSheet>;
}
