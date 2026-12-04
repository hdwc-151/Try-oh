import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, View, useColorScheme, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { StarterThumbnail } from '@/components/starter-thumbnail';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { apiRequest } from '@/services/api-client';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { StarterClosetOptions, StarterPreviewResult, StarterMixMode } from '../../../../server/starter/closet';
import { defaultMixMode, starterPieceName, wardrobeMixCopy, wardrobeScoreFormat } from '../../../../src/shared/wardrobe/mix-copy';
import { closetUiCopy } from '../../../../src/shared/wardrobe/closet-ui-copy';
import type { WardrobeLanguage } from '../../../../src/shared/wardrobe/ui-language';

type Item = StarterClosetOptions['catalog'][number];
type Slot = Item['category'];

function preview(body: unknown, signal?: AbortSignal) {
  return apiRequest<StarterPreviewResult>('/api/starter-closet/preview', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  });
}

function Choice({ label, selected = false, disabled = false, onPress, item }: {
  label: string; selected?: boolean; disabled?: boolean; onPress: () => void; item?: Item;
}) {
  const brand = useBrandColors();
  const dark = useColorScheme() === 'dark';
  return <Pressable accessibilityRole="button" accessibilityState={{ selected, disabled }}
    disabled={disabled} onPress={onPress}
    style={[styles.choice, dark && { backgroundColor: '#232523', borderColor: '#525951' },
      selected && { backgroundColor: dark ? '#293a2d' : brand.secondary, borderColor: brand.accent },
      disabled && styles.disabled]}>
    {item && <StarterThumbnail item={item} />}
    <AppText variant="subhead" style={[styles.choiceLabel, dark && { color: '#f5f4f1' }]} selectable={false}>{label}</AppText>
  </Pressable>;
}

function DraggableItem({ item, language, disabled, selected, onSelect, onDrop }: {
  item: Item; language: WardrobeLanguage; disabled: boolean; selected: boolean; onSelect: () => void; onDrop: (x: number, y: number) => void;
}) {
  const translation = useSharedValue({ x: 0, y: 0 });
  const dragging = useSharedValue(false);
  const gesture = usePanGesture({
    enabled: !disabled && Platform.OS !== 'web',
    activateAfterLongPress: 240,
    maxPointers: 1,
    onActivate: () => { dragging.set(true); },
    onUpdate: ({ translationX, translationY }) => { translation.set({ x: translationX, y: translationY }); },
    onDeactivate: ({ absoluteX, absoluteY, canceled }) => {
      if (!canceled) scheduleOnRN(onDrop, absoluteX, absoluteY);
    },
    onFinalize: () => {
      dragging.set(false);
      translation.set(withTiming({ x: 0, y: 0 }, { duration: 130 }));
    },
  });
  const movement = useAnimatedStyle(() => ({
    zIndex: dragging.get() ? 4 : 0,
    opacity: dragging.get() ? 0.88 : 1,
    transform: [{ translateX: translation.get().x }, { translateY: translation.get().y }],
  }));

  return <GestureDetector gesture={gesture}>
    <Animated.View style={[styles.piece, movement]}>
      <Choice label={starterPieceName(item, language)} item={item} selected={selected} disabled={disabled} onPress={onSelect} />
    </Animated.View>
  </GestureDetector>;
}

export function StarterMixBoard({ closet, userId }: {
  closet: StarterClosetOptions; userId: string | undefined;
}) {
  const { width, fontScale } = useWindowDimensions();
  const brand = useBrandColors();
  const dark = useColorScheme() === 'dark';
  const ink = dark ? '#f5f4f1' : colors.label;
  const { language } = useWardrobeLanguage();
  const copy = wardrobeMixCopy[language];
  const ui = closetUiCopy[language];
  const format = wardrobeScoreFormat(language);
  const name = (item: Item) => starterPieceName(item, language);
  const catalog = closet.catalog.filter(item => !closet.revision || closet.itemIds.includes(item.id));
  const [slot, setSlot] = useState<Slot>('top');
  const [itemIds, setIds] = useState(() => ['top', 'bottom'].flatMap(category => {
    const item = catalog.find(entry => entry.category === category);
    return item ? [item.id] : [];
  }));
  const [lockedIds, setLockedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<StarterMixMode>(defaultMixMode);
  const [recent, setRecent] = useState<string[]>([]);
  const [comparison, setComparison] = useState<{ before: string[]; result: StarterPreviewResult }>();
  const [notice, setNotice] = useState('');
  const dropAreas = useRef<Partial<Record<Slot, ComponentRef<typeof View> | null>>>({});
  const input = { itemIds, lockedIds };
  const ready = itemIds.length >= 2;
  const stableIds = useDebouncedValue(itemIds, 275);
  const activeSlots = (Object.keys(copy.slots) as Slot[]).filter(category => catalog.some(item => item.category === category));

  const score = useQuery({
    queryKey: ['starter-preview', userId, closet.revision, stableIds],
    queryFn: ({ signal }) => preview({ itemIds: stableIds }, signal),
    enabled: Boolean(userId) && ready && stableIds === itemIds,
    staleTime: 60_000,
  });
  const suggest = useMutation({
    mutationFn: () => preview({ ...input, mode, recent, suggest: true }),
    onSuccess: next => {
      if (!next.changed) {
        setNotice(copy.noAlternative);
        return;
      }
      setComparison({ before: itemIds, result: next });
      setRecent(current => [...current, itemIds.slice().sort().join(',')].slice(-8));
      setIds(next.itemIds);
      setNotice('');
    },
  });

  const active = catalog.find(item => item.category === slot && itemIds.includes(item.id));
  const held = active !== undefined && lockedIds.includes(active.id);
  const selectable = catalog.filter(item => item.category === slot);
  const categoryNames = catalog.filter(item => itemIds.includes(item.id)).map(name);
  const details = comparison?.result.comparison;
  const creative = comparison?.result.creative;
  const evaluation = comparison?.result.evaluation ?? (stableIds === itemIds ? score.data?.evaluation : undefined);
  const row = width >= 370 && fontScale < 1.35;

  const select = (item: Item) => {
    const prior = catalog.find(candidate => candidate.category === item.category && itemIds.includes(candidate.id));
    if (suggest.isPending || (prior && lockedIds.includes(prior.id)) || prior?.id === item.id) return;
    setIds(current => [...current.filter(id => id !== prior?.id), item.id]);
    setComparison(undefined);
    setNotice('');
    suggest.reset();
  };

  return <>
    <AppText accessibilityRole="header" variant="headline" style={{ color: ink }}>{copy.title}</AppText>
    <View style={[styles.board, { borderColor: brand.accent }, dark && { backgroundColor: '#202420' }]}>
      <AppText variant="headline" style={{ color: ink }}>{copy.board}</AppText>
      <AppText variant="subhead" style={{ color: ink }}>{Platform.OS === 'web' ? copy.clickHint : copy.touchHint}</AppText>
      <View style={styles.choices}>
        {activeSlots.map(category => {
          const chosen = catalog.find(item => item.category === category && itemIds.includes(item.id));
          const label = copy.slots[category as keyof typeof copy.slots];
          return <View key={category} ref={node => { dropAreas.current[category] = node; }} collapsable={false}
            style={[styles.dropSlot, dark && { borderColor: '#858c82' }, slot === category && { borderColor: brand.accent }]}>
            <Pressable accessibilityRole="button" accessibilityState={{ selected: slot === category }}
              accessibilityLabel={label + ' · ' + (chosen ? name(chosen) : ui.emptySlot)}
              style={{ gap: spacing.xs, minHeight: 48, justifyContent: 'center' }} onPress={() => setSlot(category)}>
              <AppText variant="caption" style={{ color: ink, fontWeight: '700' }}>{label}</AppText>
              {chosen && <StarterThumbnail item={chosen} size={54} />}
              <AppText variant="caption" style={{ color: ink }}>{chosen ? name(chosen) : ui.emptySlot}</AppText>
            </Pressable>
          </View>;
        })}
      </View>
    </View>

    <View style={[styles.choices, styles.pieces]}>
      {selectable.map(item => <DraggableItem key={item.id} item={item} language={language}
        selected={active?.id === item.id} disabled={suggest.isPending || held}
        onSelect={() => select(item)} onDrop={(x, y) => {
          dropAreas.current[item.category]?.measureInWindow((left, top, w, h) => {
            if (x >= left && x <= left + w && y >= top && y <= top + h) select(item);
            else setNotice(ui.wrongSlot);
          });
        }} />)}
    </View>

    {active && <View style={styles.choices}>
      <Choice label={(held ? copy.unlock : copy.keep) + ' ' + name(active)} selected={held} disabled={suggest.isPending}
        onPress={() => setLockedIds(current => held ? current.filter(id => id !== active.id) : [...current, active.id])} />
      {slot !== 'top' && slot !== 'bottom' && <Choice label={copy.remove} disabled={held || suggest.isPending}
        onPress={() => {
          setIds(current => current.filter(id => id !== active.id));
          setComparison(undefined);
          setNotice('');
          suggest.reset();
        }} />}
    </View>}

    <AppText accessibilityRole="header" variant="headline" style={{ color: ink }}>{copy.modeLabel}</AppText>
    <View style={styles.choices}>{(Object.keys(copy.modes) as StarterMixMode[]).map(value => <Choice key={value} label={copy.modes[value]}
      selected={value === mode} disabled={suggest.isPending}
      onPress={() => { setMode(value); setComparison(undefined); setNotice(''); suggest.reset(); }} />)}</View>
    {evaluation && <View style={styles.score}>
      <AppText variant="headline" style={{ color: ink }}>{(creative ? copy.harmony : copy.score) + ' ' + format(evaluation.score)}/100</AppText>
      {language === 'vi' && <AppText variant="subhead" style={{ color: ink }}>{evaluation.vetoReason || evaluation.reason}</AppText>}
      {creative && <>
        <AppText variant="subhead" style={{ color: ink }}>{copy.novelty} {format(creative.novelty)}%</AppText>
        {creative.repetitionPenalty > 0 && <AppText variant="subhead" style={{ color: ink }}>{copy.repetition} {format(creative.repetitionPenalty)}</AppText>}
        <AppText variant="headline" style={{ color: ink }}>{copy.score} {format(creative.score)}/100</AppText>
      </>}
    </View>}
    {score.isError && <AppButton title={copy.retry} variant="secondary" onPress={() => void score.refetch()} />}
    <AppButton title={copy.suggest} disabled={!ready} loading={suggest.isPending} onPress={() => suggest.mutate()} />
    {(notice || suggest.error) && <AppText accessibilityLiveRegion="polite" style={{ color: ink }}>{suggest.error ? copy.unavailable : notice}</AppText>}

    {comparison && details && <View style={styles.board}>
      <AppText variant="headline" accessibilityRole="header">{copy.comparison}</AppText>
      <View style={{ flexDirection: row ? 'row' : 'column', gap: spacing.md }}>
        <View style={row ? styles.column : undefined}>
          <AppText variant="headline">{copy.before} · {format(details.before)}/100</AppText>
          <AppText variant="subhead">{catalog.filter(item => comparison.before.includes(item.id)).map(name).join(', ')}</AppText>
        </View>
        <View style={row ? styles.column : undefined}>
          <AppText variant="headline">{copy.after} · {format(details.after)}/100</AppText>
          <AppText variant="subhead">{categoryNames.join(', ')}</AppText>
        </View>
      </View>
      <AppButton title={copy.restore} variant="secondary" disabled={suggest.isPending} onPress={() => {
        setIds(comparison.before);
        setLockedIds(current => current.filter(id => comparison.before.includes(id)));
        setComparison(undefined);
        setNotice(copy.restored);
        suggest.reset();
      }} />
    </View>}
  </>;
}

const styles = StyleSheet.create({
  board: { gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pieces: { zIndex: 1 },
  piece: { maxWidth: '100%' },
  choice: {
    flexDirection: 'row', gap: spacing.sm, alignItems: 'center',
    minHeight: Platform.OS === 'android' ? 48 : 44, borderRadius: radius.md, borderWidth: 1,
    borderColor: colors.separator, backgroundColor: colors.surface, paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, maxWidth: '100%',
  },
  choiceLabel: { flexShrink: 1, color: colors.label },
  dropSlot: { flexGrow: 1, flexBasis: '28%', borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed',
    borderColor: colors.secondaryLabel, padding: spacing.sm, minWidth: 82 },
  disabled: { opacity: 0.6 },
  column: { flex: 1 },
  score: { gap: spacing.xs },
});
