import { onlineManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

/**
 * Máy đang có mạng hay không, theo `onlineManager` của React Query (nối với NetInfo trong `app/_layout`).
 * Lúc mới mở app chưa biết thì coi như có mạng.
 */
export function useIsOnline() {
  return useSyncExternalStore(
    (onChange) => onlineManager.subscribe(onChange),
    () => onlineManager.isOnline(),
    () => true,
  );
}
