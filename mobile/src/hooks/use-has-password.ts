import { useAuth } from '@/providers/auth-provider';

/** Tài khoản chỉ đăng nhập bằng Google chưa có mật khẩu Fitsy, nên không đổi email/mật khẩu bằng "mật khẩu hiện tại" được. */
export function useHasPassword() {
  const auth = useAuth();
  const providers: unknown = auth.user?.app_metadata.providers ?? [auth.user?.app_metadata.provider];
  return Array.isArray(providers) && providers.includes('email');
}
