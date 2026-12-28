import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { fetch as expoFetch } from 'expo/fetch';
import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, View, useWindowDimensions, type HostInstance } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet, HeroAnchor } from '@/components/bottom-sheet';
import { FilterButton, FilterSheet, type FilterSection } from '@/components/filter-sheet';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { WardrobePagination } from '@/components/wardrobe-pagination';
import { useSheetItem } from '@/hooks/use-sheet-item';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { useAuth } from '@/providers/auth-provider';
import { useChromeScroll } from '@/providers/chrome-provider';
import { apiBaseUrl, apiRequest } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { categoryNames } from '@/screens/wardrobe';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment, GarmentCategory } from '@/types/api';
import { t } from '@/i18n';
import {
  ALL_LOOK_COLLECTIONS, SAMPLE_CLOSET_PACKS, sampleItemImagePath, sampleItemNames, sampleItemsOfPack,
  sampleLookCollectionsOf, sampleLookImagePath, sampleLookName, sampleLooksOf, type SampleClosetItem, type SampleLookGroup,
} from '../../../../src/shared/sample-closet/catalog';
import { clampWardrobePage, DEFAULT_WARDROBE_PAGE_SIZE, WARDROBE_PAGE_SIZES, wardrobePageSlice, type WardrobePageSize } from '../../../../src/shared/wardrobe/pagination';

const LOOKS = 'looks';
const CATEGORY_ORDER: GarmentCategory[] = ['tops', 'outerwear', 'bottoms', 'onepiece', 'shoes', 'accessories'];
const sampleUri = (path: string) => apiBaseUrl + path;

type Entry = { kind: 'look'; id: string } | { kind: 'item'; item: SampleClosetItem };

/** Ảnh món mẫu gửi lên như ảnh người dùng chọn (trên máy: cùng dạng tệp multipart của expo/fetch). */
async function sampleUploadFile(item: SampleClosetItem) {
  const response = await expoFetch(sampleUri(sampleItemImagePath(item)));
  if (!response.ok) throw new Error(t('Chưa tải được ảnh món mẫu.'));
  const name = item.id + '.webp';
  if (Platform.OS === 'web') return { blob: await response.blob() };
  const bytes = new Uint8Array(await response.arrayBuffer());
  return { blob: { name, type: 'image/webp', bytes: async () => bytes } as unknown as Blob };
}

/**
 * Tủ đồ mẫu cho người mới: "Bộ phối sẵn" (ảnh cả bộ, bấm là mặc thử ở tab Thử đồ AI) và các gói
 * phong cách (thêm từng món vào tủ của mình). Ảnh do máy chủ phục vụ ở /sample-closet.
 */
export function SampleClosetScreen() {
  const colors = useColors();
  const brand = useBrandColors();
  const onChromeScroll = useChromeScroll();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { language } = useWardrobeLanguage();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<string>(LOOKS);
  const [lookCollection, setLookCollection] = useState<string>(ALL_LOOK_COLLECTIONS);
  const [adding, setAdding] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const [error, setError] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const lookSheet = useSheetItem<string>();
  const columns = width >= 700 ? 3 : 2;
  const itemWidth = Math.floor((width - spacing.md * 2 - spacing.md * (columns - 1)) / columns);

  const allEntries = useMemo<Entry[]>(() => tab === LOOKS
    ? sampleLooksOf(lookCollection).map((id) => ({ kind: 'look', id }))
    : [...sampleItemsOfPack(tab)]
      .sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category))
      .map((item) => ({ kind: 'item', item })), [tab, lookCollection]);
  // Phân trang riêng từng mục (10/20/50/Tất cả); đổi mục thì về trang 1.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<WardrobePageSize>(DEFAULT_WARDROBE_PAGE_SIZE);
  const listRef = useRef<FlatList<Entry>>(null);
  const currentPage = clampWardrobePage(page, allEntries.length, pageSize);
  const entries = wardrobePageSlice(allEntries, currentPage, pageSize);

  const addToWardrobe = async (item: SampleClosetItem) => {
    if (adding || !session) return;
    setAdding(item.id);
    setError(null);
    try {
      const file = await sampleUploadFile(item);
      const names = sampleItemNames(item);
      const form = new FormData();
      form.append('name', names[language]);
      form.append('names', JSON.stringify(names));
      form.append('category', item.category);
      form.append('frontOriginal', file.blob);
      form.append('frontProcessed', file.blob);
      await apiRequest<Garment>('/api/garments', { method: 'POST', body: form, expectedUserId: session.user.id });
      haptic.success();
      setAdded((current) => new Set(current).add(item.id));
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
    } catch (addError) {
      haptic.warning();
      setError(addError instanceof Error ? addError.message : t('Chưa thêm được món vào tủ.'));
    } finally {
      setAdding(null);
    }
  };

  const wearLook = (id: string) => {
    haptic.success();
    lookSheet.leave();
    router.navigate({ pathname: '/(tabs)/home', params: { sampleLook: id } } as Href);
  };

  const lookOptions = (group: SampleLookGroup) => sampleLookCollectionsOf(group)
    .map((collection) => ({ id: collection.id, label: collection.label[language], count: sampleLooksOf(collection.id).length }));
  const filterSections: FilterSection[] = tab === LOOKS
    ? [
        { id: 'all', options: [{ id: ALL_LOOK_COLLECTIONS, label: t('Tất cả'), count: sampleLooksOf(ALL_LOOK_COLLECTIONS).length }] },
        { id: 'men', label: t('Nam'), options: lookOptions('men') },
        { id: 'women', label: t('Nữ'), options: lookOptions('women') },
        { id: 'style', label: t('Phong cách'), options: lookOptions('style') },
      ]
    : [{ id: 'packs', options: SAMPLE_CLOSET_PACKS.map((pack) => ({ id: pack.id, label: pack.label[language], count: sampleItemsOfPack(pack.id).length })) }];
  const filterValue = tab === LOOKS ? lookCollection : tab;
  const filterLabel = filterSections.flatMap((section) => section.options).find((option) => option.id === filterValue)?.label ?? '';
  const segments = [
    { id: LOOKS, label: t('Bộ phối sẵn'), active: tab === LOOKS },
    { id: SAMPLE_CLOSET_PACKS[0]!.id, label: t('Món lẻ'), active: tab !== LOOKS },
  ];
  const pickFilter = (id: string) => {
    if (tab === LOOKS) setLookCollection(id); else setTab(id);
    setError(null);
    setPage(1);
  };

  return (
    <View style={{ flex: 1 }}>
      <FlatList
        ref={listRef}
        key={columns}
        ListFooterComponent={allEntries.length > WARDROBE_PAGE_SIZES[0] ? <WardrobePagination
          total={allEntries.length}
          page={currentPage}
          pageSize={pageSize}
          language={language}
          onPageChange={(next) => { setPage(clampWardrobePage(next, allEntries.length, pageSize)); listRef.current?.scrollToOffset({ offset: 0, animated: true }); }}
          onPageSizeChange={(size) => { setPageSize(size); setPage(1); }}
        /> : undefined}
        data={entries}
        numColumns={columns}
        keyExtractor={(entry) => entry.kind === 'look' ? entry.id : entry.item.id}
        onScroll={onChromeScroll}
        scrollEventThrottle={16}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingBottom: spacing.xl, gap: spacing.md }}
        columnWrapperStyle={{ gap: spacing.md }}
        ListHeaderComponent={<View style={{ gap: spacing.sm, marginBottom: spacing.xs }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
            <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
              {segments.map((entry) => <PressableScale
                key={entry.id}
                accessibilityRole="tab"
                accessibilityState={{ selected: entry.active }}
                onPress={() => { if (entry.active) return; haptic.select(); setTab(entry.id); setError(null); setPage(1); }}
                scaleTo={0.96}
                style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.sm + 4, borderRadius: radius.full, backgroundColor: entry.active ? brand.primary : 'transparent' }}>
                <AppText selectable={false} variant="caption" style={{ color: entry.active ? colors.onBrand : colors.label, fontWeight: '700' }}>{entry.label}</AppText>
              </PressableScale>)}
            </View>
            <FilterButton label={filterLabel} onPress={() => setFilterOpen(true)}/>
          </View>
          {tab === LOOKS && <AppText variant="subhead" style={{ color: colors.secondaryLabel }}>
            {t('Bấm một bộ để xem, rồi mặc thử cả bộ ngay ở Phòng thử.')}
          </AppText>}
          {error && <Notice tone="error" text={error} onDismiss={() => setError(null)}/>}
        </View>}
        renderItem={({ item: entry }) => entry.kind === 'look'
          ? <SampleLookCard id={entry.id} width={itemWidth} name={sampleLookName(entry.id, language)} onOpen={(node) => { haptic.select(); lookSheet.show(entry.id, node); }}/>
          : <SampleItemCard
              item={entry.item}
              width={itemWidth}
              label={categoryNames[entry.item.category]}
              name={sampleItemNames(entry.item)[language]}
              added={added.has(entry.item.id)}
              busy={adding === entry.item.id}
              disabled={Boolean(adding)}
              onAdd={() => void addToWardrobe(entry.item)}
            />}
      />

      <FilterSheet visible={filterOpen} title={tab === LOOKS ? t('Bộ phối sẵn') : t('Món lẻ')} sections={filterSections} value={filterValue} onChange={pickFilter} onClose={() => setFilterOpen(false)}/>

      <BottomSheet visible={lookSheet.visible} title={lookSheet.item ? sampleLookName(lookSheet.item, language) : ''} onClose={lookSheet.hide} onClosed={lookSheet.clear}
        hero={lookSheet.item && lookSheet.origin ? { source: { uri: sampleUri(sampleLookImagePath(lookSheet.item)) }, from: lookSheet.origin, aspect: 1 } : null}>
        {lookSheet.item && <HeroAnchor><Image source={{ uri: sampleUri(sampleLookImagePath(lookSheet.item)) }} style={{ width: '100%', height: 380, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }} contentFit="contain"/></HeroAnchor>}
        <AppText variant="subhead" style={{ color: colors.secondaryLabel }}>
          {t('Mặc thử cả bộ (áo, quần/váy, giày, phụ kiện) lên ảnh của bạn. Tạo ảnh trừ 1 lượt như bình thường.')}
        </AppText>
        <AppButton title={t('Mặc thử bộ này')} icon="sparkles" onPress={() => { if (lookSheet.item) wearLook(lookSheet.item); }}/>
      </BottomSheet>
    </View>
  );
}

function SampleLookCard({ id, width, name, onOpen }: { id: string; width: number; name: string; onOpen: (node: HostInstance | null) => void }) {
  const colors = useColors();
  const imageRef = useRef<HostInstance>(null);
  return <PressableScale
    accessibilityRole="button"
    accessibilityLabel={t('Xem bộ phối sẵn {0}', name)}
    onPress={() => onOpen(imageRef.current)}
    style={{ width, padding: spacing.sm, gap: spacing.xs, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <View ref={imageRef} collapsable={false}>
      <Image source={{ uri: sampleUri(sampleLookImagePath(id)) }} recyclingKey={id} style={{ width: '100%', aspectRatio: 4 / 5, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }} contentFit="contain" transition={200}/>
    </View>
    <AppText variant="headline" numberOfLines={1} style={{ paddingHorizontal: spacing.xs }}>{name}</AppText>
  </PressableScale>;
}

function SampleItemCard({ item, width, label, name, added, busy, disabled, onAdd }: {
  item: SampleClosetItem;
  width: number;
  label: string;
  name: string;
  added: boolean;
  busy: boolean;
  disabled: boolean;
  onAdd: () => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  return <View style={{ width, padding: spacing.sm, gap: spacing.xs, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <Image source={{ uri: sampleUri(sampleItemImagePath(item)) }} recyclingKey={item.id} accessibilityLabel={name} style={{ width: '100%', aspectRatio: 1, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }} contentFit="contain" transition={200}/>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingLeft: spacing.xs }}>
      <AppText variant="caption" numberOfLines={1} style={{ flex: 1, color: colors.secondaryLabel }}>{label}</AppText>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={added ? t('Đã thêm vào tủ') : t('Thêm {0} vào tủ', name)}
        accessibilityState={{ disabled: added || disabled, busy }}
        disabled={added || disabled}
        onPress={onAdd}
        scaleTo={0.94}
        style={{ minHeight: 44, minWidth: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: spacing.sm, borderRadius: radius.full, backgroundColor: added ? colors.groupedBackground : brand.primary, opacity: disabled && !busy && !added ? 0.5 : 1 }}>
        {busy ? <ActivityIndicator size="small" color={colors.onBrand}/> : <AppIcon name={added ? 'check' : 'plus'} size={14} color={added ? brand.primary : colors.onBrand}/>}
        <AppText selectable={false} variant="caption" style={{ fontWeight: '700', color: added ? brand.primary : colors.onBrand }}>{added ? t('Đã thêm') : t('Thêm vào tủ')}</AppText>
      </PressableScale>
    </View>
  </View>;
}
