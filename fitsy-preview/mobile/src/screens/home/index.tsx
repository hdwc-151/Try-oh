import { router, type Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/app-header';
import { CollapsingHeader } from '@/components/collapsing-header';
import { TryOnScreen } from '@/screens/try-on';
import { colors } from '@/theme';

/**
 * Tab giữa "Thử đồ AI". Tủ đồ đã thành tab riêng ở thanh dưới; Shop tạm ẩn với người dùng thường
 * (sau này đi cùng tài khoản KOC/KOL/admin).
 */
export function HomeScreen() {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <CollapsingHeader><AppHeader/></CollapsingHeader>
      <TryOnScreen onOpenWardrobe={() => router.navigate('/(tabs)/wardrobe' as Href)}/>
    </SafeAreaView>
  );
}
