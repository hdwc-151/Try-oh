import { SafeAreaView } from 'react-native-safe-area-context';

import { ProfileScreen } from '@/screens/profile';
import { useColors } from '@/theme';

/** Tab "Cá nhân": không có thanh tiêu đề (theo bản vẽ Figma), nội dung bắt đầu ngay dưới thanh trạng thái. */
export default function ProfileTab() {
  const colors = useColors();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <ProfileScreen/>
    </SafeAreaView>
  );
}
