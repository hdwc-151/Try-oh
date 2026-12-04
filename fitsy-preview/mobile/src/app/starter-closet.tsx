import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useColorScheme } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { StarterThumbnail } from '@/components/starter-thumbnail';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { StarterMixBoard } from '@/screens/wardrobe/starter-mix-board';
import { ApiError, apiRequest } from '@/services/api-client';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { StarterClosetOptions } from '../../../server/starter/closet';
import { starterPieceName } from '../../../src/shared/wardrobe/mix-copy';
import { closetUiCopy } from '../../../src/shared/wardrobe/closet-ui-copy';

export default function StarterClosetScreen() {
  const { user } = useAuth();
  const { language } = useWardrobeLanguage();
  const copy = closetUiCopy[language];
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
      ? <ScreenError message={copy.reloadError} onRetry={() => void query.refetch()} />
      : <ScreenLoading label={copy.loading} />;
  }

  return <ClosetScreen key={user?.id} closet={query.data} userId={user?.id}
    apply={next => cache.setQueryData(key, next)} reload={async () => {
      const result = await query.refetch();
      if (result.error || !result.data) throw new Error(copy.reloadError);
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
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#f5f4f1' : colors.label;
  const brand = useBrandColors();
  const { language } = useWardrobeLanguage();
  const copy = closetUiCopy[language];
  const save = useMutation({
    mutationFn: (body: Draft) => apiRequest<StarterClosetOptions>('/api/starter-closet', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }),
    onSuccess: next => {
      apply(next);
      setDraft(null);
      setNotice(copy.saved);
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

  return <SafeAreaView edges={['bottom', 'left', 'right']} style={[styles.screen, dark && { backgroundColor: '#181b19' }]}>
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" removeClippedSubviews={false}>
      <AppText variant="subhead" style={{ color: ink }}>
        {closet.revision ? copy.choices(closet.itemIds.length, closet.catalog.length) : copy.available(closet.catalog.length)}
      </AppText>
      {draft ? <>
        <AppText accessibilityRole="header" variant="headline" style={{ color: ink }}>{copy.edit}</AppText>
        <AppText variant="subhead" style={{ color: ink }}>{copy.needed}</AppText>
        <View style={styles.choices}>
          {closet.catalog.map(item => {
            const checked = draft.itemIds.includes(item.id);
            return <Pressable key={item.id} accessibilityRole="checkbox"
              accessibilityState={{ checked, disabled: busy }} disabled={busy}
              style={[styles.choice, dark && { backgroundColor: '#232523', borderColor: '#525951' },
                checked && { backgroundColor: dark ? '#293a2d' : brand.secondary, borderColor: brand.accent }]}
              onPress={() => setDraft(current => current && ({
                ...current, itemIds: checked ? current.itemIds.filter(id => id !== item.id) : [...current.itemIds, item.id],
              }))}>
              <StarterThumbnail item={item}/>
              <AppText variant="subhead" style={[styles.choiceLabel, { color: ink }]}>{starterPieceName(item, language)}</AppText>
            </Pressable>;
          })}
        </View>
        {conflict && <AppText accessibilityLiveRegion="polite" style={{ color: ink }}>{copy.syncConflict}</AppText>}
        {refresh.error && <AppText accessibilityLiveRegion="polite" style={{ color: ink }}>{copy.reloadError}</AppText>}
        {!conflict && save.error && <AppText accessibilityLiveRegion="polite" style={{ color: ink }}>{copy.saveError}</AppText>}
        {conflict
          ? <AppButton title={copy.refresh} loading={refresh.isPending} onPress={() => refresh.mutate()} />
          : <AppButton title={copy.save} loading={save.isPending} disabled={!complete || busy} onPress={() => save.mutate(draft)} />}
        <AppButton title={copy.cancel} variant="secondary" disabled={busy} onPress={() => {
          setDraft(null);
          save.reset();
          refresh.reset();
        }} />
      </> : <>
        <AppButton title={closet.revision ? copy.edit : copy.choose} variant="secondary" onPress={() => {
          setDraft({ itemIds: closet.itemIds, revision: closet.revision });
          setNotice('');
        }} />
        {notice && <AppText accessibilityLiveRegion="polite" variant="subhead" style={{ color: ink }}>{notice}</AppText>}
        <StarterMixBoard key={closet.revision} closet={closet} userId={userId} />
      </>}
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.md, gap: spacing.md, alignSelf: 'center', width: '100%', maxWidth: 680 },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choice: {
    flexDirection: 'row', gap: spacing.sm, alignItems: 'center', minHeight: Platform.OS === 'android' ? 48 : 44,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, maxWidth: '100%',
  },
  choiceLabel: { flexShrink: 1, color: colors.label },
});
