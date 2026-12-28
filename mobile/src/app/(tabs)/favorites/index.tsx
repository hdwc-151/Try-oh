import { SafeAreaView } from 'react-native-safe-area-context';

import { FavoritesScreen } from '@/screens/favorites';
import { useColors } from '@/theme';

/** Tab "Outfit": không có thanh tiêu đề (theo bản vẽ Figma), nội dung bắt đầu ngay dưới thanh trạng thái. */
export default function FavoritesTab() {
  const colors = useColors();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FavoritesScreen/>
    </SafeAreaView>
  );
}
