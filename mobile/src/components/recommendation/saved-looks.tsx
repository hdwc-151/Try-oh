import { Image } from 'expo-image';
import { ScrollView, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { lookKey, type SavedLook } from '@/services/looks-api';
import { radius, spacing, useColors } from '@/theme';
import type { Garment } from '@/types/api';
import { t } from '@/i18n';

type SavedLooksProps = {
  looks: SavedLook[];
  garments: Garment[];
  /** `garments` là toàn bộ tủ đồ; chưa đủ thì món vắng mặt có thể chỉ là chưa tải, không phải đã xoá. */
  complete?: boolean;
  onApply: (look: SavedLook, items: Garment[]) => void;
  onRemove: (look: SavedLook) => void;
};

/**
 * Dải "Bộ đã lưu": bộ người dùng lưu từ gợi ý mà chưa tạo ảnh AI. Chạm để chọn bộ vào phòng thử,
 * nhấn giữ để bỏ lưu. Món đã bị xoá khỏi tủ thì không hiện; bộ không còn đủ 2 món thì ẩn.
 * Tủ đồ chưa tải hết: bộ có món chưa tải vẫn hiện (với các món đã có) để không biến mất nhầm.
 */
export function SavedLooks({ looks, garments, complete = true, onApply, onRemove }: SavedLooksProps) {
  const colors = useColors();
  const { session } = useAuth();
  const byId = new Map(garments.map((item) => [item.id, item]));
  const usable = looks
    .map((look) => ({ look, items: look.garmentIds.map((id) => byId.get(id)).filter((item): item is Garment => Boolean(item)) }))
    // Chưa tải hết tủ: chỉ cần còn một món đã tải để hiện ảnh; món còn lại đang được tải nốt.
    .filter((entry) => entry.items.length >= (complete ? 2 : 1));
  if (usable.length === 0) return null;

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ color: colors.secondaryLabel, fontWeight: '700', fontSize: 11, letterSpacing: 0.3 }}>{t('BỘ ĐÃ LƯU')} · {usable.length}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
        {usable.map(({ look, items }) => {
          const names = items.map((item) => item.name).join(', ');
          return (
            <PressableScale
              // Khoá theo tập món: bộ vừa lưu đổi từ id tạm sang id thật mà không bị gắn lại.
              key={lookKey(look.garmentIds)}
              accessibilityRole="button"
              accessibilityLabel={t('Bộ đã lưu: {0}', names)}
              accessibilityHint={t('Chạm để chọn bộ này, nhấn giữ để bỏ lưu')}
              accessibilityActions={[{ name: 'longpress', label: t('Bỏ lưu bộ này') }]}
              onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') onRemove(look); }}
              scaleTo={0.97}
              delayLongPress={450}
              onPress={() => onApply(look, items)}
              onLongPress={() => onRemove(look)}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                minHeight: 46,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: radius.lg,
                backgroundColor: colors.surface,
                borderWidth: 1,
                borderColor: colors.separator,
              }}>
              {items.slice(0, 4).map((item, index) => (
                <View
                  key={item.id}
                  style={{
                    width: 30,
                    height: 30,
                    marginLeft: index === 0 ? 0 : -6,
                    borderRadius: radius.sm,
                    borderWidth: 1,
                    borderColor: colors.separator,
                    backgroundColor: colors.surface,
                    overflow: 'hidden',
                  }}>
                  <Image source={protectedImageSource(item.frontProcessedUrl, session?.access_token, 320)} style={{ flex: 1 }} contentFit="contain" />
                </View>
              ))}
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );
}
