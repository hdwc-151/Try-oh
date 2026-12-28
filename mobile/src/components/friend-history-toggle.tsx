import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { showDialog } from '@/components/app-dialog';
import { t } from '@/i18n';

const LABEL = t('Cho bạn mới xem bài dành cho bạn bè trong 15 ngày trước khi kết bạn');
const STORAGE_KEY = 'fitsy.friend-share-past-15d';

/**
 * Lựa chọn của nút gạt được nhớ trên máy (giống chế độ sáng/tối), dùng chung cho màn Bạn bè và trang cá nhân.
 * Trước đây là state cục bộ của màn hình nên chuyển tab (màn bị gỡ) là quay về tắt.
 */
let current: boolean | null = null;

function readSaved(): boolean {
  try {
    const saved = Platform.OS === 'web' ? globalThis.localStorage?.getItem(STORAGE_KEY) ?? null : SecureStore.getItem(STORAGE_KEY);
    return saved === '1';
  } catch {
    return false;
  }
}

function getSnapshot(): boolean {
  if (current === null) current = readSaved();
  return current;
}

function setSharePast15d(next: boolean) {
  current = next;
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(STORAGE_KEY, next ? '1' : '0');
    else void SecureStore.setItemAsync(STORAGE_KEY, next ? '1' : '0').catch(() => undefined);
  } catch {
    // Không lưu được thì vẫn giữ trong phiên này.
  }
}

/**
 * Hỏi lúc gửi hoặc chấp nhận lời mời kết bạn, kèm nút gạt 15 ngày (giống web hỏi riêng ở từng lời mời).
 * Nút gạt mặc định theo lựa chọn lần trước.
 */
export function confirmFriendship(title: string, confirmLabel: string, onConfirm: (sharePast15d: boolean) => void) {
  showDialog(title, undefined, [
    { text: t('Huỷ'), style: 'cancel' },
    { text: confirmLabel, onPress: () => onConfirm(getSnapshot()) },
  ], { toggle: { label: LABEL, value: getSnapshot(), onChange: setSharePast15d } });
}
