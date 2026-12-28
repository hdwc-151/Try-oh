

import { AppText } from '@/components/app-text';
import { ChoiceRow, SettingsCard, SettingsScreen } from '@/components/settings-ui';
import { appLanguage, setAppLanguage, t } from '@/i18n';
import { schemeLabels, useResolvedScheme, useSchemePreference } from '@/theme';
import { wardrobeLanguages, type WardrobeLanguage } from '../../../../src/shared/wardrobe/ui-language';
import { showDialog } from '@/components/app-dialog';

export default function AppearanceSettingsRoute() {
  const { preference, setPreference } = useSchemePreference();
  const scheme = useResolvedScheme();
  const language = appLanguage();

  const changeLanguage = (next: WardrobeLanguage) => {
    if (next === language) return;
    showDialog(
      t('Đổi ngôn ngữ?'),
      t('App sẽ tải lại để áp dụng ngôn ngữ mới.'),
      [
        { text: t('Huỷ'), style: 'cancel' },
        { text: t('Đổi'), onPress: () => { void setAppLanguage(next); } },
      ],
    );
  };

  return <SettingsScreen>
    <SettingsCard title={t('Chế độ hiển thị')}>
      <ChoiceRow
        value={preference}
        onChange={setPreference}
        choices={[
          ['system', t(schemeLabels.system)],
          ['light', t(schemeLabels.light)],
          ['dark', t(schemeLabels.dark)],
        ]}
      />
      <AppText variant="caption">
        {preference === 'system'
          ? t('Đang dùng giao diện {0} theo cài đặt của máy.', scheme === 'dark' ? t('tối') : t('sáng'))
          : t('Lựa chọn được lưu trên máy này.')}
      </AppText>
    </SettingsCard>

    <SettingsCard title={t('Ngôn ngữ')}>
      <ChoiceRow
        value={language}
        onChange={changeLanguage}
        choices={Object.entries(wardrobeLanguages) as [WardrobeLanguage, string][]}
      />
      <AppText variant="caption">{t('App sẽ tải lại để áp dụng ngôn ngữ mới.')}</AppText>
    </SettingsCard>
  </SettingsScreen>;
}
