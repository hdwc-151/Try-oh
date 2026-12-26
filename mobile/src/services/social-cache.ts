import type { QueryClient } from '@tanstack/react-query';

import { belongsToAnotherAccount } from '@/services/query-client';
import type { SocialSnapshot } from '@/types/api';

/**
 * Ghi ảnh chụp xã hội mới từ máy chủ vào bộ nhớ đệm. Huỷ lượt tải `['social']` đang chạy trước,
 * để phản hồi cũ của lượt đó không đè lên kết quả vừa nhận. Bỏ qua ảnh chụp của tài khoản khác.
 */
export async function storeSocialSnapshot(queryClient: QueryClient, snapshot: SocialSnapshot) {
  await queryClient.cancelQueries({ queryKey: ['social'], exact: true });
  if (belongsToAnotherAccount(snapshot.me.id)) return;
  queryClient.setQueryData(['social'], snapshot);
}
