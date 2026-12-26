import { authStorage } from '@/services/auth-storage';

/** Trên web và khi chạy test, bộ nhớ đệm dùng chung kho với phiên đăng nhập (localStorage/bộ nhớ). */
export const cacheStorage = authStorage;
