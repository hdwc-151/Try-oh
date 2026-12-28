import { type Mutation, MutationCache, QueryClient } from '@tanstack/react-query';

import { ApiError } from '@/services/api-client';

let accountId: string | null = null;
const startedBy = new WeakMap<Mutation<unknown, unknown, unknown>, string>();

/** `userId` khác người đang đăng nhập: dữ liệu của họ không được ghi vào bộ nhớ đệm nữa. */
export const belongsToAnotherAccount = (userId: string | undefined) =>
  accountId !== null && userId !== undefined && userId !== accountId;

/**
 * Lượt gửi do người trước bắt đầu mà xong khi người khác đã đăng nhập: treo luôn tại đây để
 * onSuccess/onError của màn hình không chạy và không ghi dữ liệu cũ vào bộ nhớ đệm của người mới.
 */
const holdIfStale = (mutation: Mutation<unknown, unknown, unknown>) =>
  belongsToAnotherAccount(startedBy.get(mutation)) ? new Promise<never>(() => undefined) : undefined;

export const queryClient = new QueryClient({
  mutationCache: new MutationCache({
    onMutate: (_variables, mutation) => {
      if (accountId) startedBy.set(mutation, accountId);
    },
    onSuccess: (_data, _variables, _onMutateResult, mutation) => holdIfStale(mutation),
    onError: (_error, _variables, _onMutateResult, mutation) => holdIfStale(mutation),
  }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => {
        if (error instanceof ApiError && ['network_error', 'request_timeout'].includes(error.code ?? '')) return false;
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return failureCount < 1;
      },
      refetchOnReconnect: true,
      refetchOnWindowFocus: true,
    },
  },
});

/** Bỏ toàn bộ dữ liệu đã tải mỗi khi đổi người dùng, kể cả từ chưa đăng nhập sang tài khoản mới. */
export function switchQueryAccount(userId: string | null) {
  if (accountId === userId) return;
  accountId = userId;
  // Màn còn đang mở (đổi thẳng tài khoản qua liên kết email) chỉ vẽ lại khi truy vấn của nó được đặt lại.
  for (const query of queryClient.getQueryCache().getAll()) query.reset();
  queryClient.clear();
}
