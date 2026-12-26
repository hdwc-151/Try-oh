import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { apiRequest } from '@/services/api-client';
import { recommendationsQueryKey } from '@/services/recommendation';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { StyleProfile } from '@/types/api';
import { COLOR_OPTIONS, STYLE_OPTIONS, toggleProfileValue, type StyleProfileField } from '../../../src/shared/recommendation/style-options';
import { t } from '@/i18n';

const styleProfileQueryKey = ['style-profile'] as const;

const GROUPS: { field: StyleProfileField; title: string; options: { id: string; label: string; hex?: string }[] }[] = [
  { field: 'favoriteStyles', title: t('Phong cách yêu thích'), options: STYLE_OPTIONS },
  { field: 'bannedStyles', title: t('Phong cách không bao giờ mặc'), options: STYLE_OPTIONS },
  { field: 'favoriteColors', title: t('Màu yêu thích'), options: COLOR_OPTIONS },
  { field: 'bannedColors', title: t('Màu không bao giờ mặc'), options: COLOR_OPTIONS },
];

const COMFORT_LEVELS: { value: StyleProfile['comfortPriority']; label: string }[] = [
  { value: 1, label: t('Rất chỉn chu') },
  { value: 2, label: t('Chỉn chu') },
  { value: 3, label: t('Cân bằng') },
  { value: 4, label: t('Thoải mái') },
  { value: 5, label: t('Rất thoải mái') },
];

function Chip({ label, active, hex, onPress }: { label: string; active: boolean; hex?: string; onPress: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: active }}
    onPress={onPress}
    style={{
      minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.md,
      borderRadius: radius.full, backgroundColor: active ? brand.primary : colors.surface,
      borderWidth: active ? 0 : 1, borderColor: colors.separator,
    }}>
    {hex && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: hex, borderWidth: 1, borderColor: colors.separator }}/>}
    <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
  </PressableScale>;
}

/** Hồ sơ gu phối đồ (lưu trên máy chủ): bộ máy gợi ý dùng để cộng điểm và loại món bị cấm. */
export function StyleProfileEditor() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const profile = useQuery({
    queryKey: styleProfileQueryKey,
    queryFn: ({ signal }) => apiRequest<StyleProfile>('/api/style-profile', { signal }),
  });
  const [draft, setDraft] = useState<StyleProfile | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const current = draft ?? profile.data;
  const save = useMutation({
    mutationFn: (value: StyleProfile) => apiRequest<StyleProfile>('/api/style-profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    }),
    onSuccess: (saved) => {
      queryClient.setQueryData(styleProfileQueryKey, saved);
      setDraft(null);
      setFeedback({ tone: 'success', text: t('Đã lưu gu phối đồ.') });
      void queryClient.invalidateQueries({ queryKey: recommendationsQueryKey });
    },
    onError: (error) => setFeedback({ tone: 'error', text: error instanceof Error ? error.message : t('Không lưu được gu phối đồ.') }),
  });

  if (profile.isError) return <AppText variant="caption" style={{ color: colors.destructive }}>{t('Không tải được gu phối đồ.')}</AppText>;
  if (!current) return <ActivityIndicator/>;

  return <View style={{ gap: spacing.md }}>
    {GROUPS.map((group) => <View key={group.field} style={{ gap: spacing.xs }} accessibilityLabel={group.title}>
      <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{group.title}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {group.options.map((option) => <Chip
          key={option.id}
          label={t(option.label)}
          hex={option.hex}
          active={current[group.field].includes(option.id)}
          onPress={() => setDraft(toggleProfileValue(current, group.field, option.id))}
        />)}
      </View>
    </View>)}
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{t('Ưu tiên khi phối đồ')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {COMFORT_LEVELS.map((level) => <Chip
          key={level.value}
          label={level.label}
          active={current.comfortPriority === level.value}
          onPress={() => setDraft({ ...current, comfortPriority: level.value })}
        />)}
      </View>
    </View>
    <AppButton title={t('Lưu gu phối đồ')} loading={save.isPending} disabled={!draft} onPress={() => {
      setFeedback(null);
      save.mutate(current);
    }}/>
    {feedback && <Notice tone={feedback.tone} text={feedback.text} onDismiss={() => setFeedback(null)}/>}
  </View>;
}
