import { useInfiniteQuery } from '@tanstack/react-query';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import type { Garment, PageResponse } from '@/types/api';

const PAGE_SIZE = 100;

/** Danh sách tủ đồ dùng chung cho Phòng thử và Tủ đồ: cùng khoá nên chỉ tải một lần. */
export function useGarmentCatalog() {
  const { session } = useAuth();
  const userId = session?.user.id;
  return useInfiniteQuery({
    queryKey: ['garments', 'catalog', userId],
    enabled: Boolean(userId),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<Garment>>(`/api/garments?limit=${PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
  });
}
