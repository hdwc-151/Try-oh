import { SettingsCard, SettingsScreen } from '@/components/settings-ui';
import { StyleProfileEditor } from '@/components/style-profile-editor';
import { t } from '@/i18n';

export default function StyleSettingsRoute() {
  return <SettingsScreen>
    <SettingsCard title={t('Gu phối đồ')}>
      <StyleProfileEditor/>
    </SettingsCard>
  </SettingsScreen>;
}
