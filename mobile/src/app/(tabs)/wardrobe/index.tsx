import { useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/app-text';
import { GuideTarget } from '@/components/guide/guide-target';
import { SampleClosetScreen } from '@/screens/sample-closet';
import { WardrobeScreen } from '@/screens/wardrobe';
import type { PickRequest } from '@/services/outfit-rules';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { t } from '@/i18n';

type WardrobeView = 'mine' | 'samples';

/**
 * Tab "Tủ đồ": các món đồ đã thêm, và "Tủ đồ mẫu" (bộ phối sẵn mặc thử ngay, món mẫu thêm vào tủ).
 * Không có header riêng (chuông thông báo nằm ở tab Cá nhân).
 */
export default function WardrobeTab() {
  const colors = useColors();
  const brand = useBrandColors();
  const [view, setView] = useState<WardrobeView>('mine');
  // Ô "Chọn đồ" ở phòng thử mở tab này kèm `pick`: các món đang phối, để chọn tiếp ngay trong tủ.
  const { pick } = useLocalSearchParams<{ pick?: string }>();
  // Dạng "<thời điểm bấm>:<số chỗ món KOC>:<id,id>": mỗi lần bấm một giá trị khác nhau nên không cần xoá tham số
  // (setParams không ăn ở lần đầu mở tab).
  const [pickSeen, setPickSeen] = useState<string | undefined>(undefined);
  const [pickRequest, setPickRequest] = useState<PickRequest | undefined>(undefined);
  if (pick !== pickSeen) {
    setPickSeen(pick);
    if (typeof pick === 'string') {
      const [, reserved, ids = ''] = pick.split(':');
      setPickRequest({ ids: ids.split(',').filter(Boolean), reserved: Number(reserved) || 0 });
      setView('mine');
    }
  }
  const clearPick = useCallback(() => setPickRequest(undefined), []);
  const options: { value: WardrobeView; label: string }[] = [
    { value: 'mine', label: t('Tủ của tôi') },
    { value: 'samples', label: t('Tủ đồ mẫu') },
  ];
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: colors.background }}>
      <View accessibilityRole="tablist" style={{ flexDirection: 'row', minHeight: 44, marginHorizontal: spacing.md, marginTop: spacing.sm, marginBottom: spacing.sm, padding: 2, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.full, backgroundColor: colors.surface }}>
        {options.map((option) => {
          const selected = view === option.value;
          return <GuideTarget
            key={option.value}
            id={option.value === 'mine' && !selected ? 'wardrobe-mine' : undefined}
            press={() => setView('mine')}
            style={{ flex: 1 }}>
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => { if (!selected) haptic.select(); setView(option.value); }}
            style={{ flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: selected ? brand.primary : 'transparent' }}>
            <AppText variant="body" style={{ color: selected ? colors.onBrand : colors.label, fontWeight: selected ? '700' : '500' }}>{option.label}</AppText>
          </Pressable>
          </GuideTarget>;
        })}
      </View>
      {view === 'mine' ? <WardrobeScreen fixedMode="garments" pickRequest={pickRequest} onPickRequestConsumed={clearPick}/> : <SampleClosetScreen/>}
    </SafeAreaView>
  );
}
