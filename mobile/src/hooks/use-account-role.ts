import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/providers/auth-provider';
import { readRememberedRole, rememberRole } from '@/services/account-role-store';
import { apiRequest } from '@/services/api-client';
import type { AccountRole, AuthMe } from '@/types/api';

/**
 * Tài khoản đang đăng nhập là KOL/KOC (role 'koc', không tính admin).
 * KOL/KOC không kết bạn, theo dõi, bình chọn hay nhờ bạn bè chọn giúp; máy chủ cũng chặn các thao tác này.
 *
 * Role lấy từ máy chủ; trong lúc chờ thì dùng role đã lưu trên máy. Chỉ khi chưa đọc xong bộ nhớ máy
 * (vài mili giây) mới coi như KOC, để nút bị chặn không nháy lên với tài khoản KOC.
 */
function useAccountRoleState() {
  const { user } = useAuth();
  const userId = user?.id;
  const stored = useQuery({
    queryKey: ['account-role-remembered', userId],
    enabled: Boolean(userId),
    staleTime: Infinity,
    queryFn: () => readRememberedRole(userId!),
  });
  const me = useQuery({
    queryKey: ['auth-me', userId],
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const result = await apiRequest<AuthMe>('/api/auth/me');
      await rememberRole(userId!, result.user.role);
      return result;
    },
  });
  const role: AccountRole | undefined = me.data?.user.role ?? stored.data ?? undefined;
  return { userId, role, storedPending: stored.isPending };
}

/**
 * Role của tài khoản trong app ('user' | 'koc' | 'moderator' | 'admin'), lấy từ máy chủ, trong lúc chờ
 * thì dùng role đã lưu trên máy. Chưa biết thì `undefined`.
 * Khác `user.role` của Supabase (luôn là 'authenticated').
 */
export function useAccountRole(): AccountRole | undefined {
  return useAccountRoleState().role;
}

export function useIsKoc() {
  const { userId, role, storedPending } = useAccountRoleState();
  if (role) return role === 'koc';
  return Boolean(userId) && storedPending;
}
