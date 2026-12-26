import { Notice } from '@/components/notice';
import { useIsOnline } from '@/hooks/offline-status';
import { t } from '@/i18n';

/** Câu báo dùng chung khi một thao tác cần mạng mà máy đang mất mạng. */
export const offlineMessage = () => t('Bạn đang ngoại tuyến. Hãy kiểm tra kết nối mạng rồi thử lại.');

/** Dải báo mất mạng trong một màn; có mạng thì không hiện gì. */
export function OfflineNotice() {
  const online = useIsOnline();
  if (online) return null;
  return <Notice tone="info" title={t('Không có kết nối mạng')} text={offlineMessage()}/>;
}
