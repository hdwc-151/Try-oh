import { Image } from 'expo-image';
import { ActivityIndicator, Alert, Pressable, ScrollView, View } from 'react-native';

import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { PersonImageHistoryItem } from '@/types/api';

type Props = {
  items: PersonImageHistoryItem[];
  max: number;
  busyId: string | null;
  disabled: boolean;
  onSelect: (item: PersonImageHistoryItem) => void;
  onDelete: (item: PersonImageHistoryItem) => void;
};

/**
 * Ảnh toàn thân dùng gần đây. Chạm để dùng lại (kèm kết quả thử đồ cũ của ảnh),
 * giữ lâu để xoá khỏi lịch sử. Chỉ hiện khi có từ 2 ảnh trở lên.
 */
export function PersonImageHistoryStrip({ items, max, busyId, disabled, onSelect, onDelete }: Props) {
  const brand = useBrandColors();
  const { session } = useAuth();
  if (items.length < 2) return null;
  const confirmDelete = (item: PersonImageHistoryItem) => {
    haptic.warning();
    Alert.alert(
      'Xoá ảnh khỏi lịch sử?',
      item.active
        ? 'Đây là ảnh đang dùng. Outfit đã lưu vẫn được giữ trong mục Outfit.'
        : 'Outfit đã lưu từ ảnh này vẫn được giữ trong mục Outfit.',
      [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Xoá ảnh', style: 'destructive', onPress: () => onDelete(item) },
      ],
    );
  };
  return <View style={{ gap: spacing.xs }}>
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      <AppText variant="caption" style={{ flex: 1, fontWeight: '700', color: colors.label }}>Ảnh đã dùng</AppText>
      <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{items.length}/{max}</AppText>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
      {items.map((item) => <Pressable
        key={item.id}
        accessibilityRole="button"
        accessibilityLabel={item.active ? 'Ảnh đang dùng' : item.hasResults ? 'Dùng lại ảnh này, kèm kết quả thử đồ cũ' : 'Dùng lại ảnh này'}
        accessibilityHint="Giữ lâu để xoá khỏi lịch sử"
        accessibilityState={{ selected: item.active, disabled: disabled && !item.active, busy: busyId === item.id }}
        disabled={disabled}
        onPress={() => { if (!item.active) { haptic.select(); onSelect(item); } }}
        onLongPress={() => confirmDelete(item)}
        style={({ pressed }) => ({
          width: 56, height: 72, borderRadius: radius.md, borderCurve: 'continuous', overflow: 'hidden',
          borderWidth: 2, borderColor: item.active ? brand.primary : 'transparent',
          backgroundColor: colors.groupedBackground, opacity: pressed ? 0.7 : 1,
        })}>
        <Image source={protectedImageSource(item.imageUrl, session?.access_token, 160)} style={{ flex: 1 }} contentFit="cover" transition={150}/>
        {busyId === item.id && <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)' }}>
          <ActivityIndicator color="#fff"/>
        </View>}
        {item.hasResults && !item.active && <View style={{ position: 'absolute', bottom: 4, left: 4, width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
          <AppIcon name="sparkles" size={11} color={brand.primary}/>
        </View>}
      </Pressable>)}
    </ScrollView>
    <AppText variant="caption">Chạm để dùng lại ảnh cũ và kết quả thử đồ của nó. Giữ lâu để xoá.</AppText>
  </View>;
}
