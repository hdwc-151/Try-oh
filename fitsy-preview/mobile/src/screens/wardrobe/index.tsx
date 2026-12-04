import { useInfiniteQuery, useIsMutating, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { OutfitAngles } from '@/components/outfit-angles';
import { OutfitExtractCard } from '@/components/outfit-extract-card';
import { ImageViewerModal } from '@/components/image-zoom-viewer';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useLegacyOutfitTitles } from '@/hooks/use-legacy-outfit-titles';
import { useSheetItem } from '@/hooks/use-sheet-item';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, apiRequest, protectedImageSource } from '@/services/api-client';
import { clearPendingExtract, markPendingExtract, readPendingExtract, removeOutfitTitle } from '@/services/device-store';
import { haptic } from '@/services/haptics';
import { imageUploadFile } from '@/services/image-upload';
import { loadWardrobePhotos, pasteWardrobePhoto, removeWardrobePhoto, stageWardrobePhoto, type ExtractPhotoKind, type WardrobePhotoDraft } from '@/services/wardrobe-photo-drafts';
import { useChromeScroll } from '@/providers/chrome-provider';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Garment, GarmentCategory, OutfitPolicy, OutfitVisibility, PageResponse, PlanSnapshot, SavedOutfit, SocialSnapshot } from '@/types/api';
import { extractPhotoCopy, intakeCopy, wardrobeBatchCopy } from '../../../../src/shared/wardrobe/intake-copy';
import { catalogLabel, garmentCatalogCopy, garmentTagGroups, garmentTagLimit, garmentTypes, type GarmentTagId, type GarmentTypeId } from '../../../../src/shared/wardrobe/garment-catalog';
import { wardrobePageCopy } from '../../../../src/shared/wardrobe/wardrobe-page-copy';
import { collectWardrobePhotos, wardrobePhotoBatchLimit } from '../../../../src/shared/wardrobe/photo-intake';
import type { WardrobeLanguage } from '../../../../src/shared/wardrobe/ui-language';

type FailedExtraction = { category: GarmentCategory; name: string; reason: 'moderated' | 'failed' | 'not_detected' };

export type CatalogMode = 'garments' | 'outfits';
type CategoryFilter = 'all' | GarmentCategory;
type OutfitFilter = 'all' | 'complete' | 'front-only';
type CatalogEntry =
  | { key: string; type: 'garment'; item: Garment }
  | { key: string; type: 'outfit'; item: SavedOutfit };

const garmentEntry = (item: Garment): CatalogEntry => ({ key: 'garment-' + item.id, type: 'garment', item });
const outfitEntry = (item: SavedOutfit): CatalogEntry => ({ key: 'outfit-' + item.id, type: 'outfit', item });
const searchTarget = Platform.OS === 'android' ? 48 : 44;

export const categoryNames: Record<GarmentCategory, string> = {
  tops: 'Áo',
  outerwear: 'Áo khoác',
  bottoms: 'Quần / váy',
  onepiece: 'Đồ một mảnh',
  shoes: 'Giày',
  accessories: 'Phụ kiện',
};
const categoryValues = Object.keys(categoryNames) as GarmentCategory[];

const visibilityOptions: { value: OutfitVisibility; label: string }[] = [
  { value: 'private', label: 'Chỉ mình tôi' },
  { value: 'friends', label: 'Bạn bè' },
  { value: 'groups', label: 'Nhóm' },
];

const PAGE_SIZE = 40;
/** Số món tối đa AI tách từ một ảnh (khớp MAX_DETECTED_TARGETS ở máy chủ). */
const MAX_EXTRACT_ITEMS = 5;
const EXTRACT_KEY = ['ai-extract'];
const EXTRACT_TIMEOUT_MS = 65_000;
// Bổ sung thuộc tính AI cho đồ cũ: mỗi lần mở app chỉ chạy một lần, tối đa vài lô.
let attributeBackfillStarted = false;
const MAX_BACKFILL_ROUNDS = 5;

/** `fixedMode` khoá màn ở một chế độ và ẩn công tắc Món đồ/Outfit (segment Tủ đồ, tab Outfit). */
export function WardrobeScreen({ fixedMode }: { fixedMode?: CatalogMode } = {}) {
  const { session } = useAuth();
  return <WardrobeCatalog key={session?.user.id} fixedMode={fixedMode} />;
}

function WardrobeCatalog({ fixedMode }: { fixedMode?: CatalogMode }) {
  const brand = useBrandColors();
  // Cuộn xuống thu header và thanh tab, cuộn lên thì hiện lại.
  const onChromeScroll = useChromeScroll();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id;
  const { width } = useWindowDimensions();
  const [selectedMode, setMode] = useState<CatalogMode>('garments');
  const mode = fixedMode ?? selectedMode;
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [outfitFilter, setOutfitFilter] = useState<OutfitFilter>('all');
  const [query, setQuery] = useState('');
  const queryText = query.trim();
  const searchActive = Boolean(queryText);
  const debounced = useDebouncedValue(queryText);
  const searchReady = searchActive && debounced === queryText;
  const searchFilter = mode === 'garments' ? category : outfitFilter;
  const [message, setMessage] = useState<string | null>(null);
  const { language } = useWardrobeLanguage();
  const photoCopy = intakeCopy[language];
  const extractCopy = extractPhotoCopy[language];
  const copy = wardrobePageCopy[language];
  const categories = [{ value: 'all' as const, label: copy.all },
    ...categoryValues.map(value => ({ value, label: extractCopy.categories[value] }))];
  const outfitFilters = [{ value: 'all' as const, label: copy.all },
    { value: 'complete' as const, label: copy.complete }, { value: 'front-only' as const, label: copy.frontOnly }];
  const batchCopy = wardrobeBatchCopy[language];
  const [batchProgress, setBatchProgress] = useState('');
  const [photoQueue, setPhotoQueue] = useState<WardrobePhotoDraft[]>([]);
  const [photoNotice, setPhotoNotice] = useState('');
  const [photoStorageUnavailable, setPhotoStorageUnavailable] = useState(false);
  const [photoQueueReady, setPhotoQueueReady] = useState(!userId || fixedMode === 'outfits');
  const [pickingPhotos, setPickingPhotos] = useState(false);
  const pickingGuard = useRef(false);
  const confirmGuard = useRef(false);
  // Các món của lần tách gần nhất, hiện ngay trong mục "Tách đồ từ outfit" để sửa tên/loại nhanh.
  const [recentExtracted, setRecentExtracted] = useState<Garment[]>([]);
  // Giữ mục đang sửa trong lúc tấm trượt chạy hiệu ứng đóng, nội dung không biến mất giữa chừng.
  const extractSheet = useSheetItem<WardrobePhotoDraft>();
  const garmentSheet = useSheetItem<Garment>();
  const outfitSheet = useSheetItem<SavedOutfit>();
  const columns = width >= 700 ? 3 : 2;
  // Bề rộng cố định mỗi ô: hàng chỉ có 1 món không bị giãn ra cả màn.
  const itemWidth = Math.floor((width - spacing.md * 2 - spacing.md * (columns - 1)) / columns);

  // Lần tách đồ đang chờ máy chủ (kể cả khi app đã tắt giữa chừng): máy chủ vẫn xử lý và tự lưu món đồ.
  useEffect(() => {
    if (!userId || fixedMode === 'outfits') return;
    let active = true;
    void loadWardrobePhotos(userId).then(photos => {
      if (active) setPhotoQueue(photos);
    }).catch(() => {
      if (active) setPhotoStorageUnavailable(true);
    }).finally(() => { if (active) setPhotoQueueReady(true); });
    return () => { active = false; };
  }, [userId, fixedMode]);

  const pendingExtractKey = ['pending-extract', userId];
  const extractRunning = useIsMutating({ mutationKey: [...EXTRACT_KEY, userId] }) > 0;
  const pendingExtract = useQuery({
    queryKey: pendingExtractKey,
    queryFn: () => userId ? readPendingExtract(userId) : null,
    enabled: mode === 'garments' && Boolean(userId),
    refetchInterval: (query) => query.state.data ? 15_000 : false,
  });
  const awaitingServer = !extractRunning && Boolean(pendingExtract.data);

  const garments = useInfiniteQuery({
    queryKey: ['garments', 'catalog', userId],
    enabled: Boolean(userId),
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<Garment>>(`/api/garments?limit=${PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
    refetchInterval: awaitingServer ? 8_000 : false,
  });
  const outfits = useInfiniteQuery({
    queryKey: ['saved-outfits', 'catalog', session?.user.id],
    enabled: Boolean(session),
    staleTime: 0,
    refetchOnMount: 'always',
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => apiRequest<PageResponse<SavedOutfit>>(`/api/generations/outfits?limit=${PAGE_SIZE}&offset=${pageParam}`, { signal }),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
  });
  const search = useInfiniteQuery({
    queryKey: [mode === 'garments' ? 'garments' : 'saved-outfits', 'search', session?.user.id, debounced, searchFilter],
    enabled: Boolean(session) && searchReady,
    initialPageParam: 0,
    gcTime: 60_000,
    getNextPageParam: (page: PageResponse<CatalogEntry>) => page.nextOffset ?? undefined,
    queryFn: async ({ pageParam, signal }): Promise<PageResponse<CatalogEntry>> => {
      const parameters = new URLSearchParams({ q: debounced, limit: String(PAGE_SIZE), offset: String(pageParam) });
      if (mode === 'garments') {
        if (category !== 'all') parameters.set('category', category);
        const page = await apiRequest<PageResponse<Garment>>('/api/garments?' + parameters, { signal });
        return { ...page, items: page.items.map(garmentEntry) };
      }
      if (outfitFilter !== 'all') parameters.set('angle', outfitFilter);
      const page = await apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?' + parameters, { signal });
      return { ...page, items: page.items.map(outfitEntry) };
    },
  });
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const social = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
    enabled: mode === 'outfits',
  });

  const maxItems = plans.data?.current.entitlements.wardrobeItems ?? 0;
  const unlimited = plans.data?.current.unlimited ?? false;
  const garmentItems = useMemo(() => garments.data?.pages.flatMap((page) => page.items) ?? [], [garments.data?.pages]);
  const outfitItems = useMemo(() => outfits.data?.pages.flatMap((page) => page.items) ?? [], [outfits.data?.pages]);
  const garmentTotal = garments.data?.pages[0]?.total ?? 0;
  const outfitTotal = outfits.data?.pages[0]?.total ?? 0;
  const remainingSlots = unlimited ? Number.MAX_SAFE_INTEGER : Math.max(0, maxItems - garmentTotal);
  const localTitles = useLegacyOutfitTitles(mode === 'outfits' ? session?.user.id : undefined, outfitItems);

  // Đồ thêm trước khi có thuộc tính AI: nhờ máy chủ phân tích lại (không tốn lượt), xong thì tải lại tủ.
  const needsAttributes = garmentItems.some((item) => !item.attributes);
  useEffect(() => {
    if (!needsAttributes || attributeBackfillStarted) return;
    attributeBackfillStarted = true;
    void (async () => {
      let changed = false;
      try {
        for (let round = 0; round < MAX_BACKFILL_ROUNDS; round++) {
          const result = await apiRequest<{ items: Garment[]; remaining: number }>('/api/garments/attributes/backfill', { method: 'POST', timeoutMs: 120_000 });
          if (result.items.length > 0) changed = true;
          if (result.remaining === 0 || result.items.length === 0) break;
        }
      } catch {
        // Không bổ sung được (hết hạn mức, mất mạng…): gợi ý vẫn chạy bằng cách suy ra từ tên.
      }
      if (changed) void queryClient.invalidateQueries({ queryKey: ['garments'] });
    })();
  }, [needsAttributes, queryClient]);

  // Món đồ của lần tách đang chờ đã về: dọn trạng thái chờ và báo cho người dùng.
  const pendingBase = pendingExtract.data?.baseTotal;
  useEffect(() => {
    if (!userId || extractRunning || pendingBase === undefined || garmentTotal <= pendingBase) return;
    void clearPendingExtract(userId).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['pending-extract', userId] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      setMessage(batchCopy.uncertain);
    });
  }, [batchCopy.uncertain, extractRunning, garmentTotal, pendingBase, queryClient, userId]);

  const removePhoto = (draft: WardrobePhotoDraft) => {
    try {
      if (userId) removeWardrobePhoto(userId, draft);
    } catch {
      setPhotoNotice(photoCopy.cacheFailed);
    }
    setPhotoQueue(current => current.filter(photo => photo.id !== draft.id));
  };

  const extract = useMutation({
    mutationKey: [...EXTRACT_KEY, userId],
    mutationFn: async ({ drafts, category, itemType, output }: {
      drafts: WardrobePhotoDraft[];
      category?: GarmentCategory;
      itemType?: GarmentTypeId;
      output: 'crop' | 'original';
    }) => {
      if (!userId) throw new ApiError(batchCopy.failed, 401);
      const saved: Garment[] = [];
      const messages: string[] = [];
      let slots = remainingSlots;
      for (const [index, draft] of drafts.entries()) {
        if (slots <= 0) { messages.push(batchCopy.full); break; }
        setBatchProgress(batchCopy.working(index + 1, drafts.length));
        const form = new FormData();
        form.append('file', imageUploadFile(draft.asset, 'garment.jpg'));
        form.append('category', category ?? 'auto');
        form.append('output', output);
        form.append('language', language);
        if (category) form.append('mode', 'single');
        if (itemType) form.append('itemType', itemType);
        form.append('persist', 'true');
        await markPendingExtract(userId, garmentTotal + saved.length);
        try {
          const result = await apiRequest<{ garments?: Garment[]; failed?: FailedExtraction[] }>('/api/garments/ai-extract', {
            method: 'POST', body: form, timeoutMs: EXTRACT_TIMEOUT_MS, expectedUserId: userId,
            headers: { 'Idempotency-Key': 'wardrobe-' + draft.id },
          });
          await clearPendingExtract(userId);
          const items = result.garments ?? [];
          const failures = result.failed?.length ?? 0;
          const label = draft.asset.fileName ?? batchCopy.photo + ' ' + (index + 1);
          if (items.length) {
            saved.push(...items);
            slots -= items.length;
            removePhoto(draft);
            messages.push(label + ' · ' + batchCopy.added(items.length) + (failures ? ' ' + batchCopy.skipped(failures) : ''));
          } else {
            messages.push(label + ' · ' + batchCopy.notDetected);
          }
        } catch (error) {
          const status = error instanceof ApiError ? error.status : 0;
          if (status !== 0) await clearPendingExtract(userId);
          messages.push(status === 0 ? batchCopy.uncertain : batchCopy.failed);
          if (status !== 400 && status !== 413 && status !== 422) break;
        }
      }
      return { garments: saved, messages };
    },
    onSuccess: ({ garments: items, messages }) => {
      setRecentExtracted(items);
      setMessage(messages.join('\n'));
    },
    onSettled: () => {
      setBatchProgress('');
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      void queryClient.invalidateQueries({ queryKey: pendingExtractKey });
      confirmGuard.current = false;
    },
  });


  const pickImage = async (source: 'camera' | 'library' | 'clipboard', kind: ExtractPhotoKind) => {
    if (!userId || !photoQueueReady || extractRunning || awaitingServer || pickingGuard.current) return;
    const available = wardrobePhotoBatchLimit - photoQueue.length;
    if (available <= 0) {
      setPhotoNotice(photoCopy.limit(wardrobePhotoBatchLimit));
      return;
    }
    pickingGuard.current = true;
    setPickingPhotos(true);
    setPhotoNotice('');
    try {
      let staged: WardrobePhotoDraft[];
      if (source === 'clipboard') {
        const draft = await pasteWardrobePhoto(userId, kind);
        if (!draft) { setPhotoNotice(photoCopy.emptyClipboard); return; }
        staged = [draft];
      } else {
        if (source === 'camera' && Platform.OS !== 'web') {
          const permission = await ImagePicker.requestCameraPermissionsAsync();
          if (!permission.granted) {
            Alert.alert(extractCopy.camera, extractCopy.cameraPermission);
            return;
          }
        }
        const options: ImagePicker.ImagePickerOptions = {
          mediaTypes: ['images'], quality: 0.85,
          preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        };
        const selection = source === 'camera' ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync({
            ...options, allowsMultipleSelection: available > 1, selectionLimit: available,
          });
        if (selection.canceled) return;
        const { accepted, rejected, overflow } = collectWardrobePhotos(selection.assets, photoQueue.length, asset => {
          try { imageUploadFile(asset, 'photo.jpg'); return true; } catch { return false; }
        });
        staged = [];
        for (const asset of accepted) staged.push(await stageWardrobePhoto(userId, kind, asset));
        setPhotoNotice([
          rejected ? photoCopy.rejected(rejected) : '',
          overflow ? photoCopy.limit(wardrobePhotoBatchLimit) : '',
          Platform.OS !== 'web' && staged.some(draft => !draft.persisted) ? photoCopy.cacheFailed : '',
        ].filter(Boolean).join(' '));
      }
      if (staged.length) {
        const next = [...photoQueue, ...staged];
        setPhotoQueue(next);
        if (!photoQueue.length) extractSheet.show(next[0]);
      }
    } catch (error) {
      setPhotoNotice(error instanceof RangeError ? photoCopy.rejected(1)
        : source === 'clipboard' ? photoCopy.emptyClipboard : photoCopy.pickerError);
    } finally {
      pickingGuard.current = false;
      setPickingPhotos(false);
    }
  };
  // Thêm 1 món: hỏi nguồn ảnh bằng hộp thoại hệ thống, loại đồ chọn ở bước xác nhận.
  const addSingleItem = () => {
    if (!photoQueueReady || pickingGuard.current) return;
    Alert.alert(extractCopy.single, extractCopy.singleHint, [
      { text: photoCopy.paste, onPress: () => void pickImage('clipboard', 'single') },
      { text: photoCopy.choose, onPress: () => void pickImage('library', 'single') },
      { text: extractCopy.cancel, style: 'cancel' },
    ]);
  };

  const entries = useMemo<CatalogEntry[]>(() => {
    if (mode === 'garments') {
      return garmentItems
        .filter((item) => category === 'all' || item.category === category)
        .map(garmentEntry);
    }
    return outfitItems
      .filter((item) => (
        outfitFilter === 'all'
        || (outfitFilter === 'complete' && Boolean(item.backImageUrl))
        || (outfitFilter === 'front-only' && !item.backImageUrl)
      ))
      .map(outfitEntry);
  }, [category, garmentItems, mode, outfitFilter, outfitItems]);

  const resultEntries = searchReady ? search.data?.pages.flatMap(page => page.items) ?? [] : [];
  const resultCount = searchReady ? search.data?.pages[0]?.total : undefined;
  const searchPending = searchActive && (!searchReady || search.isPending);
  const searchError = searchReady ? search.error : null;
  const isFetchingMore = searchActive ? search.isFetchingNextPage
    : mode === 'garments' ? garments.isFetchingNextPage : outfits.isFetchingNextPage;
  const loadError = garments.error ?? outfits.error ?? plans.error;
  if (loadError) {
    return <ScreenError
      message={language === 'vi' && loadError instanceof Error ? loadError.message : copy.loadFailed}
      onRetry={() => { void garments.refetch(); void outfits.refetch(); void plans.refetch(); }}
    />;
  }
  if (garments.data === undefined || outfits.data === undefined || plans.data === undefined) {
    return <ScreenLoading variant="grid" label={copy.loading}/>;
  }

  const currentCount = mode === 'garments' ? garmentTotal : outfitTotal;
  const currentLimit = mode === 'garments' ? plans.data.current.entitlements.wardrobeItems : plans.data.current.entitlements.savedOutfits;
  const extracting = extractRunning || awaitingServer;
  const extractError = extract.error;
  const policies = social.data?.policies ?? [];

  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        key={mode + '-' + columns}
        data={searchActive ? resultEntries : entries}
        keyboardShouldPersistTaps="handled"
        numColumns={columns}
        keyExtractor={(entry) => entry.key}
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        onScroll={onChromeScroll}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md, flexGrow: 1 }}
        columnWrapperStyle={{ gap: spacing.md }}
        onEndReachedThreshold={0.45}
        onEndReached={() => {
          if (searchActive) {
            if (searchReady && search.hasNextPage && !search.isFetching) void search.fetchNextPage();
            return;
          }
          if (mode === 'garments' && garments.hasNextPage && !garments.isFetchingNextPage) void garments.fetchNextPage();
          if (mode === 'outfits' && outfits.hasNextPage && !outfits.isFetchingNextPage) void outfits.fetchNextPage();
        }}
        refreshControl={<RefreshControl
          refreshing={searchActive ? searchReady && search.isRefetching
            : mode === 'garments' ? garments.isRefetching && !awaitingServer : outfits.isRefetching}
          onRefresh={() => {
            if (searchActive) {
              if (searchReady) void search.refetch();
            } else if (mode === 'garments') void garments.refetch();
            else void outfits.refetch();
          }}
          tintColor={brand.primary as string}
        />}
        ListHeaderComponent={<View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
          {!fixedMode && <View accessibilityRole="tablist" style={{ flexDirection: 'row', minHeight: 44, padding: 2, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.full, backgroundColor: colors.surface }}>
            {([
              { value: 'garments' as const, label: copy.garments },
              { value: 'outfits' as const, label: copy.outfits },
            ]).map((option) => {
              const selected = mode === option.value;
              return <Pressable
                key={option.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => { if (!selected) haptic.select(); setMode(option.value); setQuery(''); setMessage(null); }}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: selected ? brand.primary : 'transparent' }}>
                <AppText variant="body" style={{ color: selected ? colors.onBrand : colors.label, fontWeight: selected ? '700' : '500' }}>{option.label}</AppText>
              </Pressable>;
            })}
          </View>}

          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <AppText variant="headline">{mode === 'garments' ? copy.garmentHeading : copy.outfitHeading}</AppText>
            <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{currentCount}/{unlimited ? '∞' : currentLimit}</AppText>
          </View>

          <View style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: searchTarget, paddingLeft: spacing.sm,
              gap: spacing.sm, backgroundColor: colors.surface, borderColor: colors.separator, borderWidth: 1, borderRadius: radius.md }}>
              <AppIcon name="search" size={18} color={colors.secondaryLabel} />
              <TextInput value={query} onChangeText={setQuery}
                accessibilityLabel={mode === 'garments' ? copy.search : copy.searchOutfits}
                placeholder={mode === 'garments' ? copy.searchGarmentHint : copy.searchOutfitHint}
                placeholderTextColor={colors.secondaryLabel} autoCorrect={false} returnKeyType="search" maxLength={96}
                style={{ flex: 1, minHeight: searchTarget, fontSize: 16, color: colors.label, paddingRight: query ? 0 : spacing.sm }} />
              {!!query && <Pressable accessibilityRole="button" accessibilityLabel={copy.clear}
                onPress={() => setQuery('')} style={{ width: searchTarget, height: searchTarget, alignItems: 'center', justifyContent: 'center' }}>
                <AppIcon name="close" size={18} color={colors.label} />
              </Pressable>}
            </View>
            {searchPending && <AppText variant="caption" accessibilityLiveRegion="polite">{copy.searching}</AppText>}
            {!searchError && resultCount !== undefined && <AppText variant="caption" accessibilityLiveRegion="polite">
              {copy.found(resultCount)}
            </AppText>}
            {searchError && <View style={{ gap: spacing.xs }}>
              <AppText accessibilityLiveRegion="polite">{copy.searchFailed}</AppText>
              <AppButton title={copy.retry} variant="secondary" onPress={() => void search.refetch()} />
            </View>}
          </View>
          {!searchActive && mode === 'garments' && <OutfitExtractCard
            extracting={extracting}
            sourceBusy={!photoQueueReady || pickingPhotos || Boolean(extractSheet.item)}
            full={remainingSlots === 0}
            maxItems={Math.min(MAX_EXTRACT_ITEMS, Math.max(remainingSlots, 0))}
            // Món đã xoá hoặc đổi tên sau đó: lấy bản mới nhất từ danh sách tủ đồ.
            recent={recentExtracted
              .map((item) => garmentItems.find((garment) => garment.id === item.id))
              .filter((item): item is Garment => Boolean(item))}
            accessToken={session?.access_token}
            onCapture={() => void pickImage('camera', 'outfit')}
            onPick={() => void pickImage('library', 'outfit')}
            language={language}
            onAddSingle={addSingleItem}
            onOpenGarment={(garment) => garmentSheet.show(garment)}
          />}
          {!searchActive && mode === 'garments' && <View style={{
            gap: spacing.xs, padding: spacing.sm, borderRadius: radius.md,
            backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.separator,
          }}>
            {photoQueue.length > 0 && <>
              <AppText accessibilityLiveRegion="polite" variant="subhead">{photoCopy.nativePending(photoQueue.length)}</AppText>
              <AppText variant="caption">{photoQueue.every(photo => photo.persisted) ? photoCopy.deviceHint : photoCopy.sessionHint}</AppText>
              <AppButton title={photoCopy.review} variant="secondary"
                disabled={extracting || pickingPhotos || Boolean(extractSheet.item)}
                onPress={() => { setMessage(null); extract.reset(); extractSheet.show(photoQueue[0]); }} />
              <AppButton title={photoCopy.discard} variant="secondary"
                disabled={extracting || pickingPhotos || Boolean(extractSheet.item)}
                onPress={() => { setPhotoNotice(''); photoQueue.forEach(removePhoto); }} />
            </>}
              {photoQueue.filter(draft => draft.kind === 'outfit').length > 1 && <AppButton title={batchCopy.extractAll}
                disabled={extracting || pickingPhotos || Boolean(extractSheet.item) || remainingSlots === 0}
                onPress={() => {
                  if (confirmGuard.current) return;
                  confirmGuard.current = true;
                  setMessage(null);
                  extract.mutate({ drafts: photoQueue.filter(draft => draft.kind === 'outfit'), output: 'crop' });
                }} />}
            <AppButton title={photoCopy.paste} variant="secondary"
              disabled={extracting || !photoQueueReady || pickingPhotos || Boolean(extractSheet.item) || remainingSlots === 0}
              onPress={() => void pickImage('clipboard', 'outfit')} />
            {!!photoNotice && <AppText accessibilityLiveRegion="polite" variant="caption">{photoNotice}</AppText>}
            {photoStorageUnavailable && <AppText accessibilityLiveRegion="polite" variant="caption">{photoCopy.cacheFailed}</AppText>}
          </View>}
          {!searchActive && mode === 'garments' && <InsightTeaser icon="sparkles" title={copy.quick} text={copy.quickHint} onPress={() => router.push('/starter-closet')}/>}
          {!searchActive && mode === 'garments' && currentCount >= 3 && <InsightTeaser icon="sparkles" title={copy.insights} text={copy.frequency} onPress={() => router.push('/wardrobe-insights')}/>}
          {!searchActive && mode === 'outfits' && currentCount >= 2 && <InsightTeaser icon="people" title={copy.poll} onPress={() => router.push('/poll-create')}/>}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {(mode === 'garments' ? categories : outfitFilters).map((filter) => {
              const active = mode === 'garments' ? category === filter.value : outfitFilter === filter.value;
              return <Chip key={filter.value} label={filter.label} active={active} onPress={() => {
                if (mode === 'garments') setCategory(filter.value as CategoryFilter);
                else setOutfitFilter(filter.value as OutfitFilter);
              }}/>;
            })}
          </ScrollView>

          {mode === 'garments' && batchProgress && <Notice tone="info" text={batchProgress}/>}
          {mode === 'garments' && extractError && <Notice
            tone="error"
            text={extractError instanceof ApiError && extractError.status === 0
              ? batchCopy.uncertain
              : batchCopy.failed}
          />}
          {message && <Notice key={message} tone="success" text={message} onDismiss={() => setMessage(null)} autoHideMs={4500}/>}
        </View>}
        ListEmptyComponent={searchPending || searchError ? undefined : <Animated.View entering={FadeIn.duration(220)} style={{ flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, marginBottom: spacing.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}>
            <AppIcon name={mode === 'garments' ? 'hanger' : 'sparkles'} size={30} color={brand.primary}/>
          </View>
          <AppText variant="headline">{searchActive ? copy.none
            : mode === 'garments' ? copy.emptyGarments : copy.emptyOutfits}</AppText>
          <AppText variant="subhead" style={{ textAlign: 'center' }}>
            {searchActive ? copy.tryFilter : mode === 'garments'
              ? garmentTotal === 0 ? copy.addPhoto : copy.tryFilter
              : outfitTotal === 0 ? copy.makeOutfit : copy.tryFilter}
          </AppText>
        </Animated.View>}
        ListFooterComponent={isFetchingMore
          ? <View style={{ paddingVertical: spacing.lg }}><ActivityIndicator color={brand.primary as string}/></View>
          : undefined}
        renderItem={({ item: entry, index }) => <Animated.View entering={index < 12 ? FadeIn.duration(240).delay(index * 30) : FadeIn.duration(200)}>
          {entry.type === 'garment'
          ? <PressableScale
              accessibilityRole="button"
              accessibilityLabel={'Sửa ' + entry.item.name}
              onPress={() => garmentSheet.show(entry.item)}
              style={{ width: itemWidth, gap: spacing.xs, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
              <Image
                source={protectedImageSource(entry.item.frontProcessedUrl || entry.item.frontOriginalUrl, session?.access_token, 320)}
                recyclingKey={entry.key}
                style={{ width: '100%', aspectRatio: 1, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}
                contentFit="contain"
                transition={200}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="headline" numberOfLines={1}>{entry.item.name}</AppText>
                  <AppText variant="caption" style={{ color: colors.secondaryLabel }}>{extractCopy.categories[entry.item.category]}</AppText>
                </View>
                <AppIcon name="edit" size={18} color={colors.secondaryLabel}/>
              </View>
            </PressableScale>
          : <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Sửa outfit"
              onPress={() => outfitSheet.show(entry.item)}
              style={{ width: itemWidth, gap: spacing.sm, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
              <OutfitAngles compact front={entry.item.frontImageUrl} back={entry.item.backImageUrl}/>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="headline" numberOfLines={1}>{(entry.item.title ?? localTitles?.[entry.item.id]) || (entry.item.backImageUrl ? copy.complete : copy.frontOnly)}</AppText>
                  <AppText variant="caption" numberOfLines={1}>
                    {copy.count(entry.item.garmentIds.length)} · {new Date(entry.item.createdAt).toLocaleDateString(language)}
                    {social.data ? ' · ' + visibilityLabel(policies.find((policy) => policy.outfitId === entry.item.id)?.visibility ?? social.data.me.defaultVisibility) : ''}
                  </AppText>
                </View>
                <AppIcon name="edit" size={18} color={colors.secondaryLabel}/>
              </View>
            </PressableScale>}
        </Animated.View>}
      />

      <ExtractConfirmSheet
        key={extractSheet.item?.id}
        kind={extractSheet.item?.kind ?? 'outfit'}
        asset={extractSheet.item?.asset ?? null}
        visible={extractSheet.visible}
        maxItems={Math.min(MAX_EXTRACT_ITEMS, remainingSlots)}
        onClose={extractSheet.hide}
        onClosed={extractSheet.clear}
        onSkip={extractSheet.item ? () => {
          if (!extractSheet.item) return;
          removePhoto(extractSheet.item);
          extractSheet.hide();
        } : undefined}
        language={language}
        onConfirm={(singleCategory, itemType, output) => {
          const draft = extractSheet.item;
          if (!draft || confirmGuard.current || extracting) return;
          confirmGuard.current = true;
          extractSheet.hide();
          setMessage(null);
          extract.mutate({ drafts: [draft], category: singleCategory ?? undefined, itemType, output });
        }}
      />
      {garmentSheet.item && <GarmentEditor
        key={garmentSheet.item.id}
        garment={garmentSheet.item}
        language={language}
        setItems={garmentSheet.item.attributes?.setId
          ? garmentItems.filter((item) => item.id !== garmentSheet.item?.id && item.attributes?.setId === garmentSheet.item?.attributes?.setId)
          : []}
        onOpenGarment={(item) => garmentSheet.show(item)}
        visible={garmentSheet.visible}
        onClose={garmentSheet.hide}
        onClosed={garmentSheet.clear}
        onDone={setMessage}
      />}
      {outfitSheet.item && <OutfitEditor
        key={outfitSheet.item.id}
        outfit={outfitSheet.item}
        visible={outfitSheet.visible}
        title={outfitItems.find(item => item.id === outfitSheet.item?.id)?.title ?? outfitSheet.item.title ?? localTitles?.[outfitSheet.item.id] ?? ''}
        policy={policies.find((policy) => policy.outfitId === outfitSheet.item?.id)}
        social={social.data}
        onClose={outfitSheet.hide}
        onClosed={outfitSheet.clear}
        onDone={setMessage}
      />}
    </View>
  );
}

function visibilityLabel(value: OutfitVisibility) {
  return visibilityOptions.find((option) => option.value === value)?.label ?? 'Chỉ mình tôi';
}

function Chip({ label, active, onPress, disabled }: { label: string; active: boolean; onPress: () => void; disabled?: boolean }) {
  const brand = useBrandColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityState={{ selected: active, disabled }}
    disabled={disabled}
    onPress={onPress}
    scaleTo={0.94}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full, borderWidth: 1, borderColor: active ? brand.primary : colors.separator, backgroundColor: active ? brand.primary : colors.surface }}>
    {/* Độ đậm giữ nguyên khi đổi trạng thái để chip không đổi bề rộng (Android). */}
    <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
  </PressableScale>;
}

function ExtractConfirmSheet({ kind, asset, visible, maxItems, onClose, onClosed, onConfirm, onSkip, language }: {
  kind: ExtractPhotoKind;
  asset: ImagePicker.ImagePickerAsset | null;
  visible: boolean;
  maxItems: number;
  onClose: () => void;
  onClosed: () => void;
  onConfirm: (singleCategory: GarmentCategory | null, itemType: GarmentTypeId | undefined, output: 'crop' | 'original') => void;
  onSkip?: () => void;
  language: WardrobeLanguage;
}) {
  const copy = extractPhotoCopy[language];
  const single = kind === 'single';
  const batchCopy = wardrobeBatchCopy[language];
  const [itemType, setItemType] = useState<GarmentTypeId>();
  // Loại đồ của món cần thêm (chỉ ở chế độ thêm 1 món).
  const [singleCategory, setSingleCategory] = useState<GarmentCategory>('tops');
  return <BottomSheet visible={visible} title={single ? copy.reviewSingle : copy.reviewOutfit} onClose={onClose} onClosed={onClosed}>
    {asset && <Image source={{ uri: asset.uri }} style={{ width: '100%', height: 260, borderRadius: radius.lg, backgroundColor: colors.surface }} contentFit="contain"/>}
    {single && <View style={{ gap: spacing.xs }}>
      <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>{copy.chooseCategory}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categoryValues.map((value) => <Chip key={value} label={copy.categories[value]} active={singleCategory === value} onPress={() => { setSingleCategory(value); setItemType(undefined); }}/>)}
      </View>
    </View>}
    {single && <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{batchCopy.chooseType}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {garmentTypes[singleCategory].map(choice => <Chip key={choice.id} label={catalogLabel(choice, language)}
          active={itemType === choice.id} onPress={() => setItemType(current => current === choice.id ? undefined : choice.id)}/>)}
      </View>
    </View>}
    <AppText variant="body">{batchCopy.hint}</AppText>
    <AppButton title={single ? batchCopy.extract : batchCopy.extractAll} icon="sparkles"
      disabled={!asset || maxItems <= 0} onPress={() => onConfirm(single ? singleCategory : null, itemType, 'crop')}/>
    {single && <AppButton title={batchCopy.useOriginal} variant="secondary" disabled={!asset || maxItems <= 0}
      onPress={() => onConfirm(singleCategory, itemType, 'original')}/>}
    {!!onSkip && <AppButton title={intakeCopy[language].skip} variant="secondary" onPress={onSkip}/>}
    <AppButton title={copy.cancel} variant="secondary" onPress={onClose}/>
  </BottomSheet>;
}

/** Tên tiếng Việt của phong cách AI nhận ra (thuộc tính món đồ). */
const STYLE_NAMES: Record<NonNullable<Garment['attributes']>['styles'][number], string> = {
  casual: 'Thường ngày',
  street: 'Đường phố',
  sport: 'Thể thao',
  office: 'Công sở',
  formal: 'Trang trọng',
  party: 'Dự tiệc',
  traditional: 'Truyền thống',
  cosplay: 'Hóa trang',
  loungewear: 'Mặc nhà',
};
const WARMTH_NAMES = ['', 'Rất mát', 'Mát', 'Vừa', 'Ấm', 'Rất ấm'];

function GarmentEditor({ garment, setItems, visible, onClose, onClosed, onDone, onOpenGarment, language }: {
  garment: Garment;
  language: WardrobeLanguage;
  /** Các món khác tách từ cùng một ảnh outfit (cùng bộ gốc). */
  setItems: Garment[];
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onDone: (message: string) => void;
  onOpenGarment: (garment: Garment) => void;
}) {
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const copy = garmentCatalogCopy[language];
  const [name, setName] = useState(garment.name);
  const [category, setCategory] = useState<GarmentCategory>(garment.category);
  const [itemType, setItemType] = useState<GarmentTypeId | null>(garment.attributes?.itemType ?? null);
  const [tags, setTags] = useState<GarmentTagId[]>(garment.attributes?.tags ?? []);
  const [tagsOpen, setTagsOpen] = useState(false);
  const [viewing, setViewing] = useState<string | null>(null);
  const trimmed = name.trim();
  const changed = trimmed !== garment.name || category !== garment.category || itemType !== (garment.attributes?.itemType ?? null)
    || tags.join(',') !== (garment.attributes?.tags ?? []).join(',');
  const save = useMutation({
    mutationFn: () => apiRequest<Garment>('/api/garments/' + encodeURIComponent(garment.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed, category, itemType, tags }),
      expectedUserId: session?.user.id,
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      onDone(copy.saved);
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest<void>('/api/garments/' + encodeURIComponent(garment.id), { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      onDone(copy.deleted);
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  return <BottomSheet visible={visible} title={copy.edit} onClose={onClose} onClosed={onClosed} dismissable={!busy}>
    <ImageViewerModal uri={viewing} title={garment.name} onClose={() => setViewing(null)}/>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={copy.image} onPress={() => setViewing(garment.frontProcessedUrl || garment.frontOriginalUrl)}>
      <Image source={protectedImageSource(garment.frontProcessedUrl || garment.frontOriginalUrl, session?.access_token, 320)} style={{ width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.surface }} contentFit="contain"/>
    </Pressable>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{copy.name}</AppText>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder={copy.name}
        placeholderTextColor={colors.secondaryLabel}
        returnKeyType="done"
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
    </View>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{copy.category}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categoryValues.map(value => <Chip key={value} label={extractPhotoCopy[language].categories[value]} active={category === value}
          onPress={() => { if (value !== category) { setCategory(value); setItemType(null); } }}/>)}
      </View>
    </View>
    <AppText variant="caption">{copy.type}</AppText>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
      {garmentTypes[category].map(choice => <Chip key={choice.id} label={catalogLabel(choice, language)}
        active={itemType === choice.id} onPress={() => setItemType(current => current === choice.id ? null : choice.id)}/>)}
    </View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: tagsOpen }} onPress={() => setTagsOpen(current => !current)}
      style={{ minHeight: 44, justifyContent: 'center', borderTopWidth: 1, borderColor: colors.separator }}>
      <AppText variant="subhead">{copy.tags}{tags.length ? ' (' + tags.length + ')' : ''}</AppText>
    </Pressable>
    {tagsOpen && <View style={{ gap: spacing.sm }}>
      <AppText variant="caption">{copy.tagLimit}</AppText>
      {(Object.keys(garmentTagGroups) as (keyof typeof garmentTagGroups)[]).map(group => <View key={group} style={{ gap: spacing.xs }}>
        <AppText variant="caption">{copy[group]}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
          {garmentTagGroups[group].map(choice => <Chip key={choice.id} label={catalogLabel(choice, language)}
            disabled={!tags.includes(choice.id) && tags.length >= garmentTagLimit} active={tags.includes(choice.id)}
            onPress={() => setTags(current => current.includes(choice.id) ? current.filter(tag => tag !== choice.id) : [...current, choice.id])}/>)}
        </View>
      </View>)}
    </View>}
    {language === 'vi' && garment.attributes && garment.attributes.source === 'vision' && <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">AI nhận ra</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
        {[...garment.attributes.styles.map((style) => STYLE_NAMES[style]), WARMTH_NAMES[garment.attributes.warmth]].filter(Boolean).map((label) => <View
          key={label}
          style={{ paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}>
          <AppText variant="caption" style={{ color: colors.label, fontWeight: '600' }}>{label}</AppText>
        </View>)}
      </View>
    </View>}
    {setItems.length > 0 && <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{copy.sameSet}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {setItems.map((item) => <PressableScale
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={'Mở ' + item.name}
          disabled={busy}
          onPress={() => onOpenGarment(item)}
          style={{ width: 72, gap: 4 }}>
          <Image source={protectedImageSource(item.frontProcessedUrl || item.frontOriginalUrl, session?.access_token, 160)} style={{ width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.surface }} contentFit="contain"/>
          <AppText variant="caption" numberOfLines={1} style={{ color: colors.label }}>{item.name}</AppText>
        </PressableScale>)}
      </ScrollView>
    </View>}
    {error && <Notice tone="error" text={copy.updateFailed}/>}
    <AppButton title={copy.save} loading={save.isPending} disabled={!changed || !trimmed || busy} onPress={() => save.mutate()}/>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={() => Alert.alert(copy.delete, undefined, [
        { text: copy.cancel, style: 'cancel' },
        { text: copy.delete, style: 'destructive', onPress: () => remove.mutate() },
      ])}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 }}>
      {remove.isPending ? <ActivityIndicator color={colors.destructive}/> : <AppIcon name="trash" size={18} color={colors.destructive}/>}
      <AppText variant="headline" style={{ color: colors.destructive }}>{copy.delete}</AppText>
    </Pressable>
  </BottomSheet>;
}

function OutfitEditor({ outfit, visible, title: initialTitle, policy, social, onClose, onClosed, onDone }: {
  outfit: SavedOutfit;
  visible: boolean;
  onClosed: () => void;
  title: string;
  policy: OutfitPolicy | undefined;
  social: SocialSnapshot | undefined;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const { height: windowHeight } = useWindowDimensions();
  const groups = social?.groups ?? [];
  const initialVisibility: OutfitVisibility = policy?.visibility ?? social?.me.defaultVisibility ?? 'private';
  const [title, setTitle] = useState(initialTitle);
  const [originalTitle] = useState(initialTitle);
  const [visibility, setVisibility] = useState<OutfitVisibility>(initialVisibility);
  const [groupIds, setGroupIds] = useState<string[]>(policy?.groupIds ?? []);
  const [viewing, setViewing] = useState<string | null>(null);
  const policyChanged = Boolean(social) && (visibility !== initialVisibility || groupIds.slice().sort().join(',') !== (policy?.groupIds ?? []).slice().sort().join(','));
  const titleChanged = title.trim() !== originalTitle.trim();
  const changed = titleChanged || policyChanged;
  const needsGroup = visibility === 'groups' && groupIds.length === 0;

  const save = useMutation({
    mutationFn: async () => {
      if (policyChanged) {
        const snapshot = await apiRequest<SocialSnapshot>('/api/social/outfit-policy', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ outfitId: outfit.id, visibility, groupIds: visibility === 'groups' ? groupIds : [] }),
        });
        queryClient.setQueryData(['social'], snapshot);
      }
      if (titleChanged) {
        await apiRequest('/api/generations/outfits/' + encodeURIComponent(outfit.id) + '/title', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title: title.trim() }),
        });
        await removeOutfitTitle(outfit.id);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      onDone('Đã lưu thay đổi cho outfit.');
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest<{ deleted: boolean }>('/api/generations/outfits/' + encodeURIComponent(outfit.id), { method: 'DELETE' }),
    onSuccess: async () => {
      await removeOutfitTitle(outfit.id);
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      onDone('Đã xoá outfit.');
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;

  return <BottomSheet visible={visible} title="Sửa outfit" onClose={onClose} onClosed={onClosed} dismissable={!busy}>
    <ImageViewerModal uri={viewing} title="Outfit" onClose={() => setViewing(null)}/>
    <View style={{ width: '100%', alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.xs }}>
      <OutfitAngles front={outfit.frontImageUrl} back={outfit.backImageUrl} maxHeight={Math.round(windowHeight * 0.45)} onPressImage={(uri) => setViewing(uri)}/>
    </View>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">Tên bộ đồ</AppText>
      <TextInput
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={outfit.backImageUrl ? 'Outfit hai góc' : 'Outfit góc trước'}
        placeholderTextColor={colors.secondaryLabel}
        returnKeyType="done"
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
    </View>
    {social
      ? <View style={{ gap: spacing.xs }}>
          <AppText variant="caption">Ai được xem outfit này</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {visibilityOptions.filter((option) => option.value !== 'groups' || groups.length > 0).map((option) => <Chip key={option.value} label={option.label} active={visibility === option.value} onPress={() => setVisibility(option.value)}/>)}
          </View>
          {visibility === 'groups' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }}>
            {groups.map((group) => <Chip key={group.id} label={group.name} active={groupIds.includes(group.id)} onPress={() => setGroupIds((current) => current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id])}/>)}
          </View>}
          {needsGroup && <AppText variant="caption" style={{ color: colors.destructive }}>Chọn ít nhất một nhóm.</AppText>}
        </View>
      : <AppText variant="caption">Chưa tải được quyền xem outfit này.</AppText>}
    {error && <Notice tone="error" text={error instanceof Error ? error.message : 'Không thể cập nhật outfit.'}/>}
    <AppButton title="Lưu thay đổi" loading={save.isPending} disabled={!changed || needsGroup || busy} onPress={() => save.mutate()}/>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={() => Alert.alert('Xoá outfit?', 'Outfit sẽ bị xoá khỏi danh sách.', [
        { text: 'Huỷ', style: 'cancel' },
        { text: 'Xoá', style: 'destructive', onPress: () => remove.mutate() },
      ])}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 }}>
      {remove.isPending ? <ActivityIndicator color={colors.destructive}/> : <AppIcon name="trash" size={18} color={colors.destructive}/>}
      <AppText variant="headline" style={{ color: colors.destructive }}>Xoá outfit</AppText>
    </Pressable>
  </BottomSheet>;
}

function InsightTeaser({ icon, title, text, onPress }: { icon: 'sparkles' | 'people'; title: string; text?: string; onPress: () => void }) {
  const brand = useBrandColors();
  return <PressableScale accessibilityRole="button" accessibilityLabel={title} onPress={onPress} scaleTo={0.98}
    style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 44, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.groupedBackground }}>
    <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
      <AppIcon name={icon} size={20} color={brand.primary}/>
    </View>
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="headline" style={{ fontSize: 15 }}>{title}</AppText>
      {text ? <AppText variant="caption">{text}</AppText> : null}
    </View>
    <AppIcon name="chevronRight" size={18} color={brand.primary}/>
  </PressableScale>;
}
