import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';

import { apiRequest } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { storeSocialSnapshot } from '@/services/social-cache';
import type { SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';
import { showDialog } from '@/components/app-dialog';

export type ModerationTarget = {
  ownerId: string;
  ownerName: string;
  kind: 'post' | 'poll' | 'profile';
  /** Id bài đăng / bình chọn (không có với trang cá nhân). */
  id?: string;
};

const postSocial = (action: string, body: Record<string, unknown>) => apiRequest<SocialSnapshot>('/api/social/' + action, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/**
 * Menu "…" cho nội dung của người khác (Báo cáo, Chặn) và xác nhận xoá cho nội dung của mình.
 * onBlocked: chạy sau khi chặn thành công. Trang cá nhân của người khác tự đóng khi người đó bị chặn (app/user/[id].tsx).
 */
export function useModeration() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ action, body }: { action: string; body: Record<string, unknown> }) => postSocial(action, body),
    onSuccess: (snapshot) => {
      // Huỷ lượt tải ['social'] đang chạy trước khi ghi, để bài vừa xoá/ẩn/chặn không hiện lại.
      void storeSocialSnapshot(queryClient, snapshot);
      void queryClient.invalidateQueries({ queryKey: ['social-profile'] });
    },
    onError: (error) => showDialog(t('Thao tác thất bại.'), error instanceof Error ? error.message : undefined),
  });

  const confirmBlock = (target: ModerationTarget, onBlocked?: () => void) => {
    showDialog(
      t('Chặn {0}?', target.ownerName),
      t('Hai bạn sẽ không còn là bạn bè và không thấy bài đăng, bình chọn hay trang cá nhân của nhau. Bạn có thể bỏ chặn trong Cài đặt.'),
      [
        { text: t('Huỷ'), style: 'cancel' },
        {
          text: t('Chặn'),
          style: 'destructive',
          onPress: () => mutation.mutate({ action: 'block', body: { targetId: target.ownerId } }, {
            onSuccess: () => { haptic.success(); onBlocked?.(); },
          }),
        },
      ],
    );
  };

  /** Ẩn bài khỏi bảng tin của riêng mình, có nút hoàn tác. */
  const hidePost = (id: string) => mutation.mutate({ action: 'post-hide', body: { id } }, {
    onSuccess: () => {
      haptic.success();
      showDialog(t('Đã ẩn bài đăng.'), undefined, [
        { text: t('Hoàn tác'), onPress: () => mutation.mutate({ action: 'post-unhide', body: { id } }) },
        { text: 'OK' },
      ]);
    },
  });

  /** Menu cho nội dung của người khác. canHide: bài trên bảng tin thì thêm mục "Ẩn bài đăng". */
  const openMenu = (target: ModerationTarget, onBlocked?: () => void, canHide = false) => {
    haptic.select();
    const hideId = canHide && target.kind === 'post' ? target.id : undefined;
    showDialog(target.ownerName, undefined, [
      ...(hideId ? [{ text: t('Ẩn bài đăng'), onPress: () => hidePost(hideId) }] : []),
      {
        text: t('Báo cáo'),
        onPress: () => router.push({ pathname: '/report', params: { targetId: target.ownerId, name: target.ownerName, kind: target.kind, ...(target.id ? { id: target.id } : {}) } }),
      },
      { text: t('Chặn {0}', target.ownerName), style: 'destructive', onPress: () => confirmBlock(target, onBlocked) },
      { text: t('Huỷ'), style: 'cancel' },
    ], { cancelable: true });
  };

  /** Xoá nội dung của mình, luôn hỏi lại vì không khôi phục được. */
  const confirmDelete = (kind: 'post' | 'poll', id: string, onDeleted?: () => void) => {
    showDialog(
      kind === 'post' ? t('Xoá bài đăng') : t('Xoá bình chọn'),
      kind === 'post'
        ? t('Bài và ảnh trong bài sẽ bị xoá vĩnh viễn, không khôi phục được.')
        : t('Bình chọn và các lượt chọn sẽ bị xoá vĩnh viễn, không khôi phục được.'),
      [
        { text: t('Huỷ'), style: 'cancel' },
        {
          text: t('Xoá'),
          style: 'destructive',
          onPress: () => mutation.mutate({ action: kind === 'post' ? 'post-delete' : 'poll-delete', body: { id } }, {
            onSuccess: () => { haptic.success(); onDeleted?.(); },
          }),
        },
      ],
    );
  };

  /** Menu "…" cho bình chọn của mình: kết thúc sớm (khi còn mở) và xoá (có xác nhận). */
  const openOwnPollMenu = (id: string, title: string, active: boolean) => {
    haptic.select();
    showDialog(title, undefined, [
      ...(active ? [{ text: t('Kết thúc bình chọn'), onPress: () => mutation.mutate({ action: 'poll-close', body: { id } }, { onSuccess: () => haptic.success() }) }] : []),
      { text: t('Xoá bình chọn'), style: 'destructive' as const, onPress: () => confirmDelete('poll', id) },
      { text: t('Huỷ'), style: 'cancel' as const },
    ], { cancelable: true });
  };

  return { openMenu, openOwnPollMenu, confirmDelete, pending: mutation.isPending };
}
