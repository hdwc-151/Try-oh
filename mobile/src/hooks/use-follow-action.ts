import { useMutation, useQueryClient } from '@tanstack/react-query';

import { apiRequest } from '@/services/api-client';
import { kocKeys, type InspirationFilters } from '@/services/koc-api';
import { storeSocialSnapshot } from '@/services/social-cache';
import type { SocialSnapshot } from '@/types/api';

export type FollowAction = 'follow' | 'unfollow';

/** Theo dõi / bỏ theo dõi KOL/KOC. */
export function useFollowAction() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: ({ action, targetId }: { action: FollowAction; targetId: string }) => apiRequest<SocialSnapshot>('/api/social/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId }),
    }),
    onSuccess: (snapshot, { targetId }) => {
      void storeSocialSnapshot(queryClient, snapshot);
      void queryClient.invalidateQueries({ queryKey: ['social-profile', targetId] });
      // Lọc "Đang theo dõi" của bảng tin Cảm hứng đổi theo; danh sách vẫn mở trong tab nên tải lại ngay.
      void queryClient.invalidateQueries({
        queryKey: kocKeys.inspirationAll,
        predicate: (query) => (query.queryKey[1] as InspirationFilters | undefined)?.scope === 'following',
      });
    },
  });
  const pendingId = mutation.isPending ? mutation.variables?.targetId : undefined;
  return { ...mutation, pendingId };
}
