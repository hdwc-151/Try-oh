import { Platform } from 'react-native';

import { AppText } from '@/components/app-text';
import { DevicePermissions } from '@/components/device-permissions';
import { SettingsCard, SettingsScreen } from '@/components/settings-ui';
import { t } from '@/i18n';

export default function PermissionSettingsRoute() {
  return <SettingsScreen>
    <SettingsCard title={t('Quyền trên thiết bị')}>
      {Platform.OS === 'web'
        ? <AppText variant="subhead">{t('Trên trình duyệt, quyền máy ảnh và vị trí được quản lý trong cài đặt của trình duyệt.')}</AppText>
        : <DevicePermissions/>}
    </SettingsCard>
  </SettingsScreen>;
}
