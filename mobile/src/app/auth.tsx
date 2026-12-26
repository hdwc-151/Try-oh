import { Stack } from 'expo-router/stack';

import { AuthScreen } from '@/screens/auth';
import { t } from '@/i18n';

export default function AuthRoute() {
  return <><Stack.Title>{t('Đăng nhập')}</Stack.Title><AuthScreen/></>;
}
