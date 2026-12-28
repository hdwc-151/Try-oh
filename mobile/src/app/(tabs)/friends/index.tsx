import { SafeAreaView } from 'react-native-safe-area-context';

import { FriendsScreen } from '@/screens/friends';
import { useColors } from '@/theme';

/** Tab "Khám phá": không có thanh tiêu đề (theo bản vẽ Figma), nội dung bắt đầu ngay dưới thanh trạng thái. */
export default function FriendsTab() {
  const colors = useColors();
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <FriendsScreen/>
    </SafeAreaView>
  );
}
