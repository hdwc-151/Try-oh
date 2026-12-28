import { router } from 'expo-router';
import { Pressable } from 'react-native';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { useBrandColors } from '@/theme';
import { t } from '@/i18n';

/**
 * Nút đóng cho màn mở dạng modal/fullScreenModal. Trên iOS, màn modal là gốc của
 * ngăn điều hướng riêng nên header không có nút Quay lại; thiếu nút này người dùng bị kẹt.
 */
export function ModalCloseButton({ label }: { label?: string }) {
  const brand = useBrandColors();
  const close = () => { if (router.canGoBack()) router.back(); else router.replace('/'); };
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label ?? t('Đóng')}
    hitSlop={10}
    onPress={close}
    style={{ minWidth: 40, height: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: label ? 4 : 0 }}>
    {label
      ? <AppText variant="body" style={{ color: brand.primary, fontWeight: '600' }}>{label}</AppText>
      : <AppIcon name="close" size={22} color={brand.primary}/>}
  </Pressable>;
}
