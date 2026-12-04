import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { StarterMixBoard } from '@/screens/wardrobe/starter-mix-board';
import { ApiError, apiRequest } from '@/services/api-client';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { StarterClosetOptions } from '../../../server/starter/closet';
import { starterPieceName, wardrobeMixCopy } from '../../../src/shared/wardrobe/mix-copy';
import { wardrobeLanguages, type WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';

export default function StarterClosetScreen() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const key = ['starter-closet', user?.id];
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => apiRequest<StarterClosetOptions>('/api/starter-closet', { signal }),
    enabled: Boolean(user),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  if (!query.data) {
    return query.isError
      ? <ScreenError message={query.error.message} onRetry={() => void query.refetch()} />
      : <ScreenLoading label="Đang tải tủ đồ mẫu" />;
  }

  return <ClosetScreen key={user?.id} closet={query.data} userId={user?.id}
    apply={next => cache.setQueryData(key, next)} reload={async () => {
      const result = await query.refetch();
      if (result.error || !result.data) throw result.error ?? new Error('Chưa tải được tủ đồ mẫu.');
      return result.data;
    }} />;
}

type Draft = Pick<StarterClosetOptions, 'itemIds' | 'revision'>;

function ClosetScreen({ closet, userId, apply, reload }: {
  closet: StarterClosetOptions;
  userId: string | undefined;
  apply: (closet: StarterClosetOptions) => void;
  reload: () => Promise<StarterClosetOptions>;
}) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [notice, setNotice] = useState('');
  const brand = useBrandColors();
  const { language, setLanguage } = useWardrobeLanguage();
  const save = useMutation({
    mutationFn: (body: Draft) => apiRequest<StarterClosetOptions>('/api/starter-closet', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
    onSuccess: next => {
      apply(next);
      setDraft(null);
      setNotice('Đã lưu các món vào tài khoản.');
    },
  });
  const refresh = useMutation({
    mutationFn: reload,
    onSuccess: latest => {
      save.reset();
      setDraft({ itemIds: latest.itemIds, revision: latest.revision });
    },
  });
  const conflict = draft && (draft.revision !== closet.revision || (save.error instanceof ApiError && save.error.status === 409));
  const busy = save.isPending || refresh.isPending;
  const selected = closet.catalog.filter(item => draft?.itemIds.includes(item.id));
  const complete = selected.length >= 4 && selected.some(item => item.category === 'top')
    && selected.some(item => item.category === 'bottom');

  return <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" removeClippedSubviews={false}>
      <AppText variant="subhead">
        {closet.revision ? `Đã chọn ${closet.itemIds.length} món từ tủ mẫu.`
          : `Có ${closet.catalog.length} món để thử phối.`}
      </AppText>
      {draft ? <>
        <AppText accessibilityRole="header" variant="headline">Các món tôi có</AppText>
        <AppText variant="subhead">Chọn ít nhất 4 món, gồm một áo và một quần hoặc váy.</AppText>
        <View style={styles.choices}>
          {closet.catalog.map(item => {
            const checked = draft.itemIds.includes(item.id);
            return <Pressable key={item.id} accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: busy }} disabled={busy}
              style={[styles.choice, checked && { backgroundColor: brand.secondary, borderColor: brand.accent }]}
              onPress={() => setDraft(current => current && ({
                ...current, itemIds: checked ? current.itemIds.filter(id => id !== item.id) : [...current.itemIds, item.id],
              }))}>
              <View style={[styles.swatch, { backgroundColor: item.dominantHex }]} />
              <AppText variant="subhead" style={styles.choiceLabel}>{starterPieceName(item, language)}</AppText>
            </Pressable>;
          })}
        </View>
        {conflict && <AppText accessibilityLiveRegion="polite">Tủ vừa được sửa trên thiết bị khác. Tải lựa chọn mới để chỉnh tiếp.</AppText>}
        {refresh.error && <AppText accessibilityLiveRegion="polite">{refresh.error.message}</AppText>}
        {!conflict && save.error && <AppText accessibilityLiveRegion="polite">{save.error.message}</AppText>}
        {conflict
          ? <AppButton title="Tải lựa chọn mới" loading={refresh.isPending} onPress={() => refresh.mutate()} />
          : <AppButton title="Lưu vào tài khoản" loading={save.isPending} disabled={!complete || busy} onPress={() => save.mutate(draft)} />}
        <AppButton title="Hủy" variant="secondary" disabled={busy} onPress={() => {
          setDraft(null);
          save.reset();
          refresh.reset();
        }} />
      </> : <>
        <AppButton title="Chọn các món tôi có" variant="secondary" onPress={() => {
          setDraft({ itemIds: closet.itemIds, revision: closet.revision });
          setNotice('');
        }} />
        {notice && <AppText accessibilityLiveRegion="polite" variant="subhead">{notice}</AppText>}
        <StarterMixBoard key={closet.revision} closet={closet} userId={userId} />
      </>}
      <View style={styles.locale}>
        <AppText accessibilityRole="header" variant="subhead">{wardrobeMixCopy[language].locale}</AppText>
        <View style={styles.choices}>
          {(Object.entries(wardrobeLanguages) as [WardrobeLanguage, string][]).map(([value, label]) =>
            <Pressable key={value} accessibilityRole="button" accessibilityLanguage={value}
              accessibilityState={{ selected: language === value }} onPress={() => setLanguage(value)}
              style={[styles.choice, language === value && { backgroundColor: brand.secondary, borderColor: brand.accent }]}>
              <AppText variant="subhead" selectable={false}>{label}</AppText>
            </Pressable>
          )}
        </View>
      </View>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md, alignSelf: 'center', width: '100%', maxWidth: 680 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  locale: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.separator },
  choice: {
    flexDirection: 'row', gap: spacing.sm, alignItems: 'center', minHeight: Platform.OS === 'android' ? 48 : 44,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, maxWidth: '100%',
  },
  choiceLabel: { flexShrink: 1, color: colors.label },
  swatch: { width: 16, height: 16, borderRadius: radius.full, borderColor: colors.separator, borderWidth: 1 },
});
