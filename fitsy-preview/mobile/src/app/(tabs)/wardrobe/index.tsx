import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/app-header';
import { CollapsingHeader } from '@/components/collapsing-header';
import { WardrobeScreen } from '@/screens/wardrobe';
import { colors } from '@/theme';

/** Tab "Tủ đồ": các món đồ đã thêm, cùng header Fitsy + chuông như tab Thử đồ AI. */
export default function WardrobeTab() {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <CollapsingHeader><AppHeader/></CollapsingHeader>
      <WardrobeScreen fixedMode="garments"/>
    </SafeAreaView>
  );
}
