import { useInfiniteQuery, useIsMutating, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, BackHandler, FlatList, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, useWindowDimensions, type HostInstance } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { GuideTarget } from '@/components/guide/guide-target';
import { BottomSheet, HeroAnchor } from '@/components/bottom-sheet';
import { FilterButton, FilterSheet, type FilterSection } from '@/components/filter-sheet';
import type { Rect } from '@/utils/measure-rect';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { OutfitAngles } from '@/components/outfit-angles';
import { OutfitExtractCard, RecentExtractedStrip, SingleItemCard } from '@/components/outfit-extract-card';
import { OutfitGarmentList, OutfitInspirationRow } from '@/components/outfit-garment-list';
import { WardrobePagination } from '@/components/wardrobe-pagination';
import { ImageViewerModal } from '@/components/image-zoom-viewer';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useLegacyOutfitTitles } from '@/hooks/use-legacy-outfit-titles';
import { useIsKoc } from '@/hooks/use-account-role';
import { useSheetItem } from '@/hooks/use-sheet-item';
import { PickBar, SelectionBar } from '@/screens/wardrobe/selection-bar';
import { togglePick, type PickRequest } from '@/services/outfit-rules';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { useGarmentCatalog } from '@/hooks/use-garment-catalog';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, apiRequest, protectedImageSource } from '@/services/api-client';
import { clearPendingExtract, markPendingExtract, readPendingExtract, readWardrobePageSize, removeOutfitTitle, writeWardrobePageSize } from '@/services/device-store';
import { haptic } from '@/services/haptics';
import { DUPLICATE_CHECK_EDGE, EXTRACT_UPLOAD_EDGE, imageUploadFile, shrinkForUpload } from '@/services/image-upload';
import { kocPostHref } from '@/services/koc-api';
import { loadWardrobePhotos, pasteWardrobePhoto, removeWardrobePhoto, stageWardrobePhoto, type ExtractPhotoKind, type WardrobePhotoDraft } from '@/services/wardrobe-photo-drafts';
import { useChromeScroll } from '@/providers/chrome-provider';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { CreditStatus, Garment, GarmentCategory, OutfitPolicy, OutfitVisibility, PageResponse, PlanSnapshot, SavedOutfit, SocialSnapshot } from '@/types/api';
import { extractPhotoCopy, intakeCopy } from '../../../../src/shared/wardrobe/intake-copy';
import { collectWardrobePhotos, wardrobePhotoBatchLimit } from '../../../../src/shared/wardrobe/photo-intake';
import { clampWardrobePage, DEFAULT_WARDROBE_PAGE_SIZE, WARDROBE_PAGE_SIZES, wardrobePageSlice, type WardrobePageSize } from '../../../../src/shared/wardrobe/pagination';
import type { WardrobeLanguage } from '../../../../src/shared/wardrobe/ui-language';
import { useFeature } from '@/hooks/use-feature-flags';
import { appLanguage, appLocale, t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';
import { showDialog } from '@/components/app-dialog';

type AiExtractedGarment = { id: string; category: GarmentCategory; name: string; studioImageUrl: string };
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
  tops: t('Áo'),
  outerwear: t('Áo khoác'),
  bottoms: t('Quần / váy'),
  onepiece: t('Đồ một mảnh'),
  shoes: t('Giày'),
  accessories: t('Phụ kiện'),
};
const categoryValues = Object.keys(categoryNames) as GarmentCategory[];

const categories: { value: CategoryFilter; label: string }[] = [
  { value: 'all', label: t('Tất cả') },
  ...categoryValues.map((value) => ({ value, label: categoryNames[value] })),
];

const outfitFilters: { value: OutfitFilter; label: string }[] = [
  { value: 'all', label: t('Tất cả') },
  { value: 'complete', label: t('Đủ hai góc') },
  { value: 'front-only', label: t('Chỉ góc trước') },
];

const visibilityOptions: { value: OutfitVisibility; label: string }[] = [
  { value: 'private', label: t('Chỉ mình tôi') },
  { value: 'friends', label: t('Bạn bè') },
  { value: 'groups', label: t('Nhóm') },
];

/** Tủ đồ phân trang theo tab ngay trên máy, nên tải hết món theo lô lớn (máy chủ cho tối đa 100). */

const PAGE_SIZE = 40;
/** Số món tách mỗi ảnh khi máy chủ cũ chưa gửi entitlements.extractItemsPerPhoto. */
const LEGACY_EXTRACT_ITEMS = 5;
const EXTRACT_KEY = ['ai-extract'];
const EXTRACT_TIMEOUT_MS = 300_000;
// Bổ sung thuộc tính AI cho đồ cũ: mỗi lần mở app chỉ chạy một lần, tối đa vài lô.

/** `fixedMode` khoá màn ở một chế độ và ẩn công tắc Món đồ/Outfit (segment Tủ đồ, tab Outfit). */
type WardrobeScreenProps = {
  fixedMode?: CatalogMode;
  /** Có khi mở từ phòng thử: vào thẳng chế độ chọn đồ để phối. */
  pickRequest?: PickRequest;
  onPickRequestConsumed?: () => void;
};

export function WardrobeScreen(props: WardrobeScreenProps = {}) {
  const { session } = useAuth();
  return <WardrobeCatalog key={session?.user.id} {...props} />;
}

function WardrobeCatalog({ fixedMode, pickRequest, onPickRequestConsumed }: WardrobeScreenProps) {
  const colors = useColors();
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
  const [filterOpen, setFilterOpen] = useState(false);
  // 'pick': chọn món để phối (theo luật phối đồ và giới hạn gói); 'manage': chọn nhiều để xoá hoặc tạo bình chọn.
  const [selecting, setSelecting] = useState<'pick' | 'manage' | null>(null);
  const picking = selecting === 'pick';
  const bulkMode = selecting === 'manage';
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [pickNote, setPickNote] = useState<string | null>(null);
  const [pickFromTryOn, setPickFromTryOn] = useState(false);
  const [pickReserved, setPickReserved] = useState(0);
  const [bulkIds, setBulkIds] = useState<ReadonlySet<string>>(() => new Set());
  const [query, setQuery] = useState('');
  const [pickRequestSeen, setPickRequestSeen] = useState<PickRequest | undefined>(undefined);
  if (pickRequest !== pickRequestSeen) {
    setPickRequestSeen(pickRequest);
    if (pickRequest) {
      setSelecting('pick');
      setPickedIds(pickRequest.ids);
      setPickReserved(pickRequest.reserved);
      setPickNote(null);
      setPickFromTryOn(true);
      setCategory('all');
      setQuery('');
    }
  }
  useEffect(() => { if (pickRequest) onPickRequestConsumed?.(); }, [pickRequest, onPickRequestConsumed]);
  // Rời tab giữa chừng thì thôi chọn, để lần sau mở lại không kẹt ở chế độ chọn.
  useFocusEffect(useCallback(() => () => {
    setSelecting(null);
    setBulkIds(new Set());
    setPickedIds([]);
    setPickNote(null);
  }, []));
  // Nút Back của Android: đang chọn thì chỉ thoát chế độ chọn.
  useFocusEffect(useCallback(() => {
    if (!selecting) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelecting(null);
      if (selecting === 'pick' && pickFromTryOn) router.navigate('/(tabs)/home');
      return true;
    });
    return () => subscription.remove();
  }, [selecting, pickFromTryOn]));
  const queryText = query.trim();
  const searchActive = Boolean(queryText);
  // Đang tìm hoặc đang chọn đồ để phối thì ẩn các thẻ thêm đồ, thống kê để danh sách lên đầu.
  // Chọn nhiều thì giữ nguyên: ấn giữ một món mà các thẻ này biến mất thì danh sách nhảy dưới ngón tay.
  const listFocused = searchActive || picking;
  const debounced = useDebouncedValue(queryText);
  const searchReady = searchActive && debounced === queryText;
  const searchFilter = mode === 'garments' ? category : outfitFilter;
  const [message, setMessage] = useState<string | null>(null);
  const { language } = useWardrobeLanguage();
  const photoCopy = intakeCopy[language];
  const extractCopy = extractPhotoCopy[language];
  const aiExtractEnabled = useFeature('ai_extract');
  const socialOn = useFeature('social');
  const isKoc = useIsKoc();
  const [photoQueue, setPhotoQueue] = useState<WardrobePhotoDraft[]>([]);
  const [photoNotice, setPhotoNotice] = useState('');
  const [photoStorageUnavailable, setPhotoStorageUnavailable] = useState(false);
  const [photoQueueReady, setPhotoQueueReady] = useState(!userId || fixedMode === 'outfits');
  const [pickingPhotos, setPickingPhotos] = useState(false);
  const pickingGuard = useRef(false);
  const confirmGuard = useRef(false);
  // Các món của lần tách gần nhất, hiện ngay trong mục "Thêm nhiều món từ 1 ảnh" để sửa tên/loại nhanh.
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
  // Luồng của lượt đang tách, để tiến trình hiện ở đúng thẻ (tách nhiều món / một món mỗi ảnh).
  const runningKinds = useMutationState({
    filters: { mutationKey: [...EXTRACT_KEY, userId], status: 'pending' },
    select: (mutation) => (mutation.state.variables as { draft?: WardrobePhotoDraft } | undefined)?.draft?.kind,
  });
  const pendingExtract = useQuery({
    queryKey: pendingExtractKey,
    queryFn: () => userId ? readPendingExtract(userId) : null,
    enabled: mode === 'garments' && Boolean(userId),
    refetchInterval: (query) => query.state.data ? 15_000 : false,
  });
  const awaitingServer = !extractRunning && Boolean(pendingExtract.data);

  const garments = useGarmentCatalog();
  // Chờ máy chủ tách xong: chỉ hỏi tổng số món (1 dòng) mỗi 8 giây, đổi thì mới tải lại cả danh sách.
  const garmentProbe = useQuery({
    queryKey: ['garments', 'probe', userId],
    enabled: awaitingServer && Boolean(userId),
    queryFn: ({ signal }) => apiRequest<PageResponse<Garment>>('/api/garments?limit=1&offset=0', { signal }),
    refetchInterval: awaitingServer ? 8_000 : false,
    gcTime: 0,
  });
  const loadedGarmentTotal = garments.data?.pages[0]?.total;
  const probedGarmentTotal = garmentProbe.data?.total;
  useEffect(() => {
    if (probedGarmentTotal === undefined || loadedGarmentTotal === undefined || probedGarmentTotal === loadedGarmentTotal) return;
    void queryClient.invalidateQueries({ queryKey: ['garments', 'catalog', userId] });
  }, [probedGarmentTotal, loadedGarmentTotal, queryClient, userId]);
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

  // Phân trang Tủ đồ (10/20/50/Tất cả món mỗi trang). Lọc theo tab làm trên máy nên tải hết món về trước.
  // Trang gắn với tab + từ khoá + chế độ: đổi một trong ba thì tự về trang 1 (không cần effect).
  const pageScope = mode + '|' + category + '|' + queryText;
  const [pageState, setPageState] = useState({ scope: pageScope, page: 1 });
  const page = pageState.scope === pageScope ? pageState.page : 1;
  const setPage = (next: number) => setPageState({ scope: pageScope, page: next });
  const [pageSize, setPageSize] = useState<WardrobePageSize>(DEFAULT_WARDROBE_PAGE_SIZE);
  const listRef = useRef<FlatList<CatalogEntry>>(null);
  useEffect(() => {
    let active = true;
    void readWardrobePageSize().then((saved) => { if (active) setPageSize(saved); });
    return () => { active = false; };
  }, []);
  // Tải hết món cả ở mục Outfit: danh sách đồ đã phối của từng outfit cần tra được mọi món trong tủ.
  useEffect(() => {
    if (garments.hasNextPage && !garments.isFetchingNextPage && !garments.isError) void garments.fetchNextPage();
  }, [garments]);
  useEffect(() => {
    if (mode !== 'garments' || !searchReady) return;
    if (search.hasNextPage && !search.isFetchingNextPage && !search.isError) void search.fetchNextPage();
  }, [mode, search, searchReady]);
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  const credits = useQuery({
    queryKey: ['credits'],
    queryFn: () => apiRequest<CreditStatus>('/api/generations/credits'),
    enabled: mode === 'garments',
  });
  const social = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
    enabled: mode === 'outfits',
  });

  const maxItems = plans.data?.current.entitlements.wardrobeItems ?? 0;
  // Hạn mức tách cả bộ theo gói (Free = 0, chỉ được thêm từng món).
  const extractLimit = plans.data?.current.entitlements.extractItemsPerPhoto ?? LEGACY_EXTRACT_ITEMS;
  const unlimited = plans.data?.current.unlimited ?? false;
  const garmentItems = useMemo(() => garments.data?.pages.flatMap((page) => page.items) ?? [], [garments.data?.pages]);
  const outfitItems = useMemo(() => outfits.data?.pages.flatMap((page) => page.items) ?? [], [outfits.data?.pages]);
  const garmentTotal = garments.data?.pages[0]?.total ?? 0;
  const outfitTotal = outfits.data?.pages[0]?.total ?? 0;
  // Tủ trống thì không có gì để chọn: về màn thường, nơi có các thẻ thêm đồ.
  if (picking && garments.data && garmentTotal === 0) setSelecting(null);
  const remainingSlots = unlimited ? Number.MAX_SAFE_INTEGER : Math.max(0, maxItems - garmentTotal);
  const localTitles = useLegacyOutfitTitles(mode === 'outfits' ? session?.user.id : undefined, outfitItems);

  // Món đồ của lần tách đang chờ đã về: dọn trạng thái chờ và báo cho người dùng.
  const pendingBase = pendingExtract.data?.baseTotal;
  useEffect(() => {
    if (!userId || extractRunning || pendingBase === undefined || garmentTotal <= pendingBase) return;
    void clearPendingExtract(userId).then(() => {
      void queryClient.invalidateQueries({ queryKey: ['pending-extract', userId] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      setMessage(t('Món đồ vừa tách đã có trong tủ.'));
    });
  }, [extractRunning, garmentTotal, pendingBase, queryClient, userId]);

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
    mutationFn: async ({ draft, baseTotal, category: singleCategory, count }: { draft: WardrobePhotoDraft; baseTotal: number; category: GarmentCategory | null; count: number }) => {
      if (!userId) throw new ApiError(t('Bạn cần đăng nhập lại.'), 401);
      const form = new FormData();
      form.append('file', imageUploadFile(await shrinkForUpload(draft.asset, EXTRACT_UPLOAD_EDGE), 'garment.jpg'));
      form.append('category', singleCategory ?? 'tops');
      // Tên món do AI đặt theo ngôn ngữ giao diện đang dùng.
      form.append('language', appLanguage());
      // Thêm 1 món: chỉ tách đúng món thuộc loại đã chọn, kể cả khi ảnh lộ các món khác.
      if (singleCategory) form.append('mode', 'single');
      // Tách cả bộ: số món người dùng chọn; AI chỉ nhận diện và tạo chừng ấy món nổi bật nhất.
      else form.append('maxItems', String(count));
      form.append('persist', 'true');
      await markPendingExtract(userId, baseTotal, draft.kind);
      void queryClient.invalidateQueries({ queryKey: pendingExtractKey });
      const result = await apiRequest<{ items: AiExtractedGarment[]; garments: Garment[]; failed?: FailedExtraction[] }>('/api/garments/ai-extract', {
        method: 'POST',
        body: form,
        timeoutMs: EXTRACT_TIMEOUT_MS,
        expectedUserId: userId,
      });
      return { garments: result.garments, failed: result.failed ?? [] };
    },
    onSuccess: async ({ garments: items, failed }, { draft }) => {
      if (userId) await clearPendingExtract(userId);
      removePhoto(draft);
      setRecentExtracted(items);
      if (items.length === 0 && failed.some((item) => item.reason === 'not_detected')) {
        setMessage(draft.kind === 'single'
          ? t('AI chưa thấy món đồ thuộc loại này trong ảnh (đã hoàn lượt). Thử ảnh rõ hơn hoặc chọn đúng loại món.')
          : t('AI chưa nhận ra món đồ nào trong ảnh (đã hoàn lượt). Thử ảnh rõ hơn, thấy hết bộ đồ, hoặc dùng "Thêm một món mỗi ảnh".'));
        return;
      }
      const added = items.length === 0
        ? (failed.length > 0 ? t('Chưa thêm được món nào.') : t('Không nhận diện được món đồ nào trong ảnh. Lượt chưa dùng đã được hoàn lại.'))
        : items.length === 1 ? t('Đã thêm 1 món đồ vào tủ.') : t('Đã thêm ') + items.length + t(' món đồ vào tủ.');
      // Món AI nhận ra nhưng không tạo được ảnh sản phẩm: nói rõ lý do để người dùng biết cách chụp lại.
      const moderated = failed.filter((item) => item.reason === 'moderated');
      const otherFailed = failed.filter((item) => item.reason === 'failed');
      const blockedText = moderated.length > 0
        ? t(' Bộ lọc nội dung đã chặn ảnh của: ') + moderated.map((item) => item.name).join(', ') + t(' (đã hoàn lượt). Thử ảnh chỉ có món đồ, không lộ người.')
        : '';
      const skipped = otherFailed.length > 0
        ? t(' Chưa tách được: ') + otherFailed.map((item) => item.name).join(', ') + t(' (đã hoàn lượt). Thử chụp riêng món này.')
        : '';
      setMessage(added + blockedText + skipped);
    },
    onError: async (error, { draft }) => {
      if (error instanceof ApiError && error.status === 0) {
        // Ảnh đã gửi có thể được máy chủ xử lý tiếp. Không xếp nó lại vào lượt chờ.
        removePhoto(draft);
      } else if (userId) await clearPendingExtract(userId);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      void queryClient.invalidateQueries({ queryKey: pendingExtractKey });
      confirmGuard.current = false;
    },
  });

  /** `maxPick`: số ảnh tối đa chọn một lần từ thư viện (tách nhiều món: 1 ảnh; một món mỗi ảnh: tối đa 5). */
  const pickImage = async (source: 'camera' | 'library' | 'clipboard', kind: ExtractPhotoKind, maxPick = wardrobePhotoBatchLimit) => {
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
            showDialog(extractCopy.camera, extractCopy.cameraPermission);
            return;
          }
        }
        const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.9 };
        const selection = source === 'camera' ? await ImagePicker.launchCameraAsync(options)
          : await ImagePicker.launchImageLibraryAsync({
            ...options, allowsMultipleSelection: Math.min(available, maxPick) > 1, selectionLimit: Math.min(available, maxPick),
          });
        if (selection.canceled) return;
        // Thu nhỏ trước rồi mới kiểm tra: ảnh gốc trên 10 MB vẫn dùng được sau khi thu nhỏ.
        const prepared = await Promise.all(selection.assets.map(asset => shrinkForUpload(asset).catch(() => asset)));
        const { accepted, rejected, overflow } = collectWardrobePhotos(prepared, photoQueue.length, asset => {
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
  const allEntries = searchActive ? resultEntries : entries;
  const paged = mode === 'garments';
  const currentPage = clampWardrobePage(page, allEntries.length, pageSize);
  const listData = paged ? wardrobePageSlice(allEntries, currentPage, pageSize) : allEntries;
  const goToPage = (next: number) => {
    setPage(clampWardrobePage(next, allEntries.length, pageSize));
    if (listData.length > 0) listRef.current?.scrollToIndex({ index: 0, animated: true, viewPosition: 0, viewOffset: spacing.md });
  };
  const changePageSize = (size: WardrobePageSize) => {
    setPageSize(size);
    setPage(1);
    void writeWardrobePageSize(size);
  };
  const resultCount = searchReady ? search.data?.pages[0]?.total : undefined;
  const searchPending = searchActive && (!searchReady || search.isPending);
  const searchError = searchReady ? search.error : null;
  const isFetchingMore = searchActive ? search.isFetchingNextPage
    : mode === 'garments' ? garments.isFetchingNextPage : outfits.isFetchingNextPage;
  const bulkDelete = useMutation({
    mutationFn: async (ids: string[]) => {
      let deleted = 0;
      // Máy chủ nhận tối đa 200 món mỗi lần.
      for (let start = 0; start < ids.length; start += 200) {
        const result = await apiRequest<{ deleted: string[] }>('/api/garments/delete-many', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: ids.slice(start, start + 200) }),
        });
        deleted += result.deleted.length;
      }
      return deleted;
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: ['garments'] }); },
    onSuccess: (deleted) => {
      setSelecting(null);
      setBulkIds(new Set());
      setMessage(t('Đã xoá {0} món đồ.', deleted));
    },
  });
  const outfitPollCount = (ids: readonly string[]) => social.data
    ? social.data.polls.filter((poll) => poll.owner.id === social.data?.me.id && poll.outfits.some((item) => ids.includes(item.id))).length
    : 0;
  const bulkDeleteOutfits = useMutation({
    mutationFn: async (ids: string[]) => {
      let deleted = 0;
      let failure: unknown = null;
      const queue = [...ids];
      await Promise.all(Array.from({ length: 4 }, async () => {
        for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
          try {
            await apiRequest('/api/generations/outfits/' + encodeURIComponent(id), { method: 'DELETE' });
            await removeOutfitTitle(id);
            deleted += 1;
          } catch (error) {
            failure ??= error;
          }
        }
      }));
      if (deleted === 0 && failure) throw failure;
      return { deleted, failed: ids.length - deleted };
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      void queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    onSuccess: ({ deleted, failed }) => {
      setSelecting(null);
      setBulkIds(new Set());
      setMessage(failed > 0 ? t('Đã xoá {0} outfit, {1} outfit chưa xoá được.', deleted, failed) : t('Đã xoá {0} outfit.', deleted));
    },
  });
  const toggleBulk = (id: string) => setBulkIds((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });
  const confirmBulkDelete = () => showDialog(t('Xoá {0} món đồ?', bulkIds.size), t('Các món đã chọn sẽ bị xoá khỏi tủ đồ. Hành động này không thể hoàn tác.'), [
    { text: t('Huỷ'), style: 'cancel' },
    { text: t('Xoá'), style: 'destructive', onPress: () => bulkDelete.mutate([...bulkIds]) },
  ]);

  const confirmBulkDeleteOutfits = () => {
    const polls = outfitPollCount([...bulkIds]);
    showDialog(t('Xoá {0} outfit?', bulkIds.size), t('Các outfit đã chọn sẽ bị xoá. Hành động này không thể hoàn tác.')
      + (polls > 0 ? ' ' + t('{0} bình chọn của bạn đang dùng các outfit này cũng sẽ bị gỡ.', polls) : ''), [
      { text: t('Huỷ'), style: 'cancel' },
      { text: t('Xoá'), style: 'destructive', onPress: () => bulkDeleteOutfits.mutate([...bulkIds]) },
    ]);
  };
  const startSelecting = (next: 'pick' | 'manage') => {
    haptic.select();
    setSelecting(next);
    setBulkIds(new Set());
    setPickedIds([]);
    setPickNote(null);
    setPickFromTryOn(false);
    setPickReserved(0);
  };
  const stopSelecting = () => { setSelecting(null); setBulkIds(new Set()); setPickedIds([]); setPickNote(null); };
  const pickedGarments = pickedIds.map((id) => garmentItems.find((item) => item.id === id)).filter((item): item is Garment => Boolean(item));
  const maxPicked = plans.data?.current.entitlements.selectedGarments ?? 0;
  const pickGarment = (item: Garment) => {
    const next = togglePick(pickedGarments, item, maxPicked, pickReserved);
    if (next.full) haptic.warning(); else haptic.select();
    setPickedIds(next.picked.map((entry) => entry.id));
    setPickNote(next.note);
  };
  /** Ấn giữ một thẻ: vào chế độ chọn nhiều với thẻ đó. Đang chọn sẵn thì tính như một lần chạm. */
  const holdEntry = (entry: CatalogEntry) => {
    if (picking) { if (entry.type === 'garment') pickGarment(entry.item); return; }
    if (bulkMode) { haptic.select(); toggleBulk(entry.item.id); return; }
    startSelecting('manage');
    haptic.medium();
    setBulkIds(new Set([entry.item.id]));
  };
  const cancelPicking = () => {
    stopSelecting();
    if (pickFromTryOn) router.navigate('/(tabs)/home');
  };
  const finishPicking = () => {
    haptic.success();
    const garmentIds = pickedGarments.map((item) => item.id).join(',');
    stopSelecting();
    router.navigate({ pathname: '/(tabs)/home', params: { garmentIds } } as Href);
  };

  const loadError = (garments.data === undefined ? garments.error : null) ?? (outfits.data === undefined ? outfits.error : null) ?? (plans.data === undefined ? plans.error : null);
  if (loadError) {
    return <ScreenError
      message={loadError instanceof Error ? loadError.message : t('Không thể tải kho đồ.')}
      onRetry={() => { void garments.refetch(); void outfits.refetch(); void plans.refetch(); }}
    />;
  }
  if (garments.data === undefined || outfits.data === undefined || plans.data === undefined) {
    return <ScreenLoading variant="grid" label={mode === 'garments' ? t('Đang mở tủ đồ…') : t('Đang tải outfit…')}/>;
  }

  const allChosen = allEntries.length > 0 && allEntries.every((entry) => bulkIds.has(entry.item.id));
  const isChosen = (id: string) => picking ? pickedIds.includes(id) : bulkMode && bulkIds.has(id);
  // Outfit tải dần theo trang nên không biết trước số lượng từng nhóm; món đồ đã tải hết nên đếm được.
  const filterSections: FilterSection[] = [{
    id: mode,
    options: mode === 'garments'
      ? categories.map(({ value, label }) => ({ id: value, label, count: value === 'all' ? garmentItems.length : garmentItems.filter((item) => item.category === value).length }))
      : outfitFilters.map(({ value, label }) => ({ id: value, label })),
  }];
  const filterLabel = filterSections[0]?.options.find((option) => option.id === searchFilter)?.label ?? '';
  const currentCount = mode === 'garments' ? garmentTotal : outfitTotal;
  const currentLimit = mode === 'garments' ? plans.data.current.entitlements.wardrobeItems : plans.data.current.entitlements.savedOutfits;
  const extracting = extractRunning || awaitingServer;
  const extractingKind = runningKinds.find(Boolean) ?? pendingExtract.data?.kind ?? 'outfit';
  const extractError = extract.error;
  const policies = social.data?.policies ?? [];

  return (
    <View collapsable={false} style={{ flex: 1, backgroundColor: colors.background }}>
      <FlatList
        ref={listRef}
        key={mode + '-' + columns}
        data={listData}
        onScrollToIndexFailed={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
        keyboardShouldPersistTaps="handled"
        numColumns={columns}
        keyExtractor={(entry) => entry.key}
        contentInsetAdjustmentBehavior="automatic"
        scrollEventThrottle={16}
        onScroll={onChromeScroll}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={{ padding: spacing.md, paddingBottom: picking ? 210 : bulkMode ? 170 : spacing.xxl, gap: spacing.md, flexGrow: 1 }}
        columnWrapperStyle={{ gap: spacing.md }}
        onEndReachedThreshold={0.45}
        onEndReached={() => {
          // Tủ đồ đã tải hết món để phân trang; chỉ Outfit còn tải thêm khi cuộn.
          if (paged) return;
          if (searchActive) {
            if (searchReady && search.hasNextPage && !search.isFetching) void search.fetchNextPage();
            return;
          }
          if (outfits.hasNextPage && !outfits.isFetchingNextPage) void outfits.fetchNextPage();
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
              { value: 'garments' as const, label: t('Món đồ') },
              { value: 'outfits' as const, label: 'Outfit' },
            ]).map((option) => {
              const selected = mode === option.value;
              return <Pressable
                key={option.value}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                onPress={() => { if (!selected) haptic.select(); setMode(option.value); setQuery(''); setMessage(null); stopSelecting(); }}
                style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: selected ? brand.primary : 'transparent' }}>
                <AppText variant="body" style={{ color: selected ? colors.onBrand : colors.label, fontWeight: selected ? '700' : '500' }}>{option.label}</AppText>
              </Pressable>;
            })}
          </View>}

          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <AppText variant="headline">{picking ? t('Chọn đồ để phối') : mode === 'garments' ? t('Món đồ đã thêm') : t('Outfit đã lưu')}</AppText>
            <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{currentCount}/{unlimited ? '∞' : currentLimit}</AppText>
          </View>
          {!picking && currentCount > 0 && <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {mode === 'garments' && !bulkMode && <AppButton compact icon="sparkles" title={t('Phối đồ')} onPress={() => startSelecting('pick')} style={{ flex: 1 }}/>}
            <AppButton compact icon={bulkMode ? 'close' : 'checkboxOn'} title={bulkMode ? t('Thôi chọn') : t('Chọn nhiều')} variant="secondary" onPress={() => { if (bulkMode) { haptic.select(); stopSelecting(); } else startSelecting('manage'); }} style={{ flex: 1 }}/>
          </View>}

          <View style={{ gap: spacing.xs }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', minHeight: searchTarget, paddingLeft: spacing.sm,
              gap: spacing.sm, backgroundColor: colors.surface, borderColor: colors.separator, borderWidth: 1, borderRadius: radius.md }}>
              <AppIcon name="search" size={18} color={colors.secondaryLabel} />
              <TextInput value={query} onChangeText={setQuery}
                accessibilityLabel={mode === 'garments' ? t('Tìm trong tủ đồ') : t('Tìm bộ đồ đã lưu')}
                placeholder={mode === 'garments' ? t('Tìm trang phục hoặc phụ kiện…') : t('Tìm theo tên bộ hoặc món trong bộ…')}
                placeholderTextColor={colors.secondaryLabel} autoCorrect={false} returnKeyType="search" maxLength={96}
                style={{ flex: 1, minHeight: searchTarget, fontSize: 16, color: colors.label, paddingRight: query ? 0 : spacing.sm }} />
              {!!query && <Pressable accessibilityRole="button" accessibilityLabel={t('Xóa từ khóa')}
                onPress={() => setQuery('')} style={{ width: searchTarget, height: searchTarget, alignItems: 'center', justifyContent: 'center' }}>
                <AppIcon name="close" size={18} color={colors.label} />
              </Pressable>}
            </View>
            <FilterButton label={searchFilter === 'all' ? t('Lọc') : filterLabel} active={searchFilter !== 'all'} onPress={() => setFilterOpen(true)}/>
            </View>
            {searchPending && <AppText variant="caption" accessibilityLiveRegion="polite">{t('Đang tìm…')}</AppText>}
            {!searchError && resultCount !== undefined && <AppText variant="caption" accessibilityLiveRegion="polite">
              {resultCount} {mode === 'garments' ? t('món') : t('bộ')}{' '}{t('phù hợp')}</AppText>}
            {searchError && <View style={{ gap: spacing.xs }}>
              <AppText accessibilityLiveRegion="polite">{t('Chưa tải được kết quả.')}</AppText>
              <AppButton title={t('Thử lại')} variant="secondary" onPress={() => void search.refetch()} />
            </View>}
          </View>
          {!listFocused && mode === 'garments' && aiExtractEnabled && <OutfitExtractCard
            extracting={extracting && extractingKind === 'outfit'}
            sourceBusy={extracting || !photoQueueReady || pickingPhotos || Boolean(extractSheet.item)}
            full={remainingSlots === 0}
            maxItems={Math.min(extractLimit, Math.max(remainingSlots, 0))}
            onCapture={() => void pickImage('camera', 'outfit')}
            onPick={() => void pickImage('library', 'outfit', 1)}
            onPaste={() => void pickImage('clipboard', 'outfit')}
            language={language}
          />}
          {!listFocused && mode === 'garments' && aiExtractEnabled && <SingleItemCard
            full={remainingSlots === 0}
            maxPhotos={Math.max(0, wardrobePhotoBatchLimit - photoQueue.length)}
            language={language}
            extracting={extracting && extractingKind === 'single'}
            sourceBusy={extracting || !photoQueueReady || pickingPhotos || Boolean(extractSheet.item)}
            onCapture={() => void pickImage('camera', 'single')}
            onPick={() => void pickImage('library', 'single', wardrobePhotoBatchLimit)}
            onPaste={() => void pickImage('clipboard', 'single')}
          />}
          {!listFocused && mode === 'garments' && aiExtractEnabled && <RecentExtractedStrip
            // Món đã xoá hoặc đổi tên sau đó: lấy bản mới nhất từ danh sách tủ đồ.
            recent={recentExtracted
              .map((item) => garmentItems.find((garment) => garment.id === item.id))
              .filter((item): item is Garment => Boolean(item))}
            accessToken={session?.access_token}
            language={language}
            onOpenGarment={(garment) => garmentSheet.show(garment)}
          />}
          {/* Ảnh đang chờ xem lại và thông báo khi chọn/dán ảnh: chỉ hiện khi có. */}
          {!listFocused && mode === 'garments' && (photoQueue.length > 0 || !!photoNotice || photoStorageUnavailable) && <View style={{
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
            {!!photoNotice && <AppText accessibilityLiveRegion="polite" variant="caption">{photoNotice}</AppText>}
            {photoStorageUnavailable && <AppText accessibilityLiveRegion="polite" variant="caption">{photoCopy.cacheFailed}</AppText>}
          </View>}
          {!listFocused && mode === 'garments' && currentCount >= 3 && <InsightTeaser icon="grid" title={t('Thống kê tủ đồ')} text={t('Màu sắc và tần suất sử dụng')} onPress={() => router.push('/wardrobe-insights')}/>}
          {!listFocused && mode === 'outfits' && currentCount >= 2 && socialOn && <InsightTeaser icon="people" title={t('Tạo bình chọn')} onPress={() => router.push('/poll-create')}/>}

          {mode === 'outfits' && bulkDeleteOutfits.error && <Notice tone="error" text={bulkDeleteOutfits.error instanceof Error ? bulkDeleteOutfits.error.message : t('Không thể cập nhật outfit.')}/>}
          {mode === 'garments' && extractError && <Notice
            tone="error"
            text={extractError instanceof ApiError && extractError.status === 0
              ? t('Mất kết nối sau khi gửi ảnh. Kiểm tra Tủ đồ trước khi gửi lại.')
              : extractError instanceof Error ? extractError.message : t('Không thể tách đồ từ ảnh này.')}
          />}
          {message && <Notice key={message} tone="success" text={message} onDismiss={() => setMessage(null)} autoHideMs={4500}/>}
        </View>}
        ListEmptyComponent={searchPending || searchError ? undefined : <Animated.View entering={FadeIn.duration(220)} style={{ flex: 1, minHeight: 300, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xl }}>
          <View style={{ width: 64, height: 64, borderRadius: 32, marginBottom: spacing.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}>
            <AppIcon name="hanger" size={30} color={brand.primary}/>
          </View>
          <AppText variant="headline">{searchActive ? t('Chưa tìm thấy kết quả')
            : mode === 'garments' ? t('Chưa có món đồ nào') : t('Chưa có bộ đồ nào')}</AppText>
          <AppText variant="subhead" style={{ textAlign: 'center' }}>
            {searchActive ? t('Đổi từ khóa hoặc chọn bộ lọc khác.') : mode === 'garments'
              ? garmentTotal === 0 ? t('Chụp hoặc chọn ảnh ở trên để thêm đồ vào tủ.') : t('Thử chọn bộ lọc khác.')
              : outfitTotal === 0 ? t('Tạo outfit trong mục Thử đồ AI.') : t('Thử chọn bộ lọc khác.')}
          </AppText>
        </Animated.View>}
        ListFooterComponent={<>
          {paged && allEntries.length > WARDROBE_PAGE_SIZES[0] && <WardrobePagination
            total={allEntries.length}
            page={currentPage}
            pageSize={pageSize}
            language={language}
            onPageChange={goToPage}
            onPageSizeChange={changePageSize}
          />}
          {isFetchingMore && <View style={{ paddingVertical: spacing.lg }}><ActivityIndicator color={brand.primary as string}/></View>}
        </>}
        extraData={[selecting, pickedIds, bulkIds]}
        renderItem={({ item: entry, index }) => <Animated.View entering={index < 12 ? FadeIn.duration(240).delay(index * 30) : FadeIn.duration(200)}>
          {entry.type === 'garment'
          ? <GuideTarget id={index === 0 && picking && pickedIds.length === 0 ? 'try-pick' : undefined}><PressableScale
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isChosen(entry.item.id) } : undefined}
              accessibilityLabel={selecting ? entry.item.name : t('Sửa ') + entry.item.name}
              // Luôn gắn onLongPress: gỡ ra lúc đang giữ thì nhấc tay lại tính thêm một lần chạm, bỏ chọn món vừa chọn.
              onLongPress={() => holdEntry(entry)}
              delayLongPress={350}
              accessibilityActions={selecting ? undefined : [{ name: 'longpress', label: t('Chọn nhiều') }]}
              onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') holdEntry(entry); }}
              onPress={() => { if (picking) pickGarment(entry.item); else if (bulkMode) { haptic.select(); toggleBulk(entry.item.id); } else garmentSheet.show(entry.item); }}
              style={{ width: itemWidth, gap: spacing.xs, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)', borderWidth: 2, borderColor: isChosen(entry.item.id) ? brand.primary : 'transparent' }}>
              {selecting && <View style={{ position: 'absolute', top: spacing.sm + 4, left: spacing.sm + 4, zIndex: 1 }}>
                <AppIcon name={isChosen(entry.item.id) ? 'checkboxOn' : 'checkboxOff'} size={24} color={brand.primary}/>
              </View>}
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
                  <AppText variant="caption" style={{ color: colors.secondaryLabel }}>{categoryNames[entry.item.category]}</AppText>
                </View>
              </View>
            </PressableScale></GuideTarget>
          : <OutfitCard
              outfit={entry.item}
              width={itemWidth}
              title={(entry.item.title ?? localTitles?.[entry.item.id]) || (entry.item.backImageUrl ? t('Bộ đồ hai góc') : t('Bộ đồ góc trước'))}
              checked={bulkMode ? bulkIds.has(entry.item.id) : undefined}
              onHold={() => holdEntry(entry)}
              onOpen={(node) => { if (bulkMode) { haptic.select(); toggleBulk(entry.item.id); } else outfitSheet.show(entry.item, node); }}/>}
        </Animated.View>}
      />

      {picking && <PickBar
        picked={pickedGarments}
        max={maxPicked - pickReserved}
        note={pickNote}
        accessToken={session?.access_token}
        onRemove={pickGarment}
        onCancel={cancelPicking}
        onDone={finishPicking}/>}
      {bulkMode && <SelectionBar above={<View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <AppText variant="subhead" style={{ flex: 1, paddingLeft: spacing.xs, color: colors.label, fontWeight: '700' }} accessibilityLiveRegion="polite">{mode === 'garments' ? t('Đã chọn {0} món', bulkIds.size) : t('Đã chọn {0} outfit', bulkIds.size)}</AppText>
        <Pressable accessibilityRole="button" onPress={() => { haptic.select(); setBulkIds(allChosen ? new Set() : new Set(allEntries.map((entry) => entry.item.id))); }} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
          <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{allChosen ? t('Bỏ chọn') : t('Chọn tất cả')}</AppText>
        </Pressable>
      </View>}>
        {mode === 'outfits' && socialOn && !isKoc && <AppButton compact icon="people" title={t('Tạo bình chọn')} variant="secondary" disabled={bulkIds.size < 2 || bulkIds.size > 3 || bulkDeleteOutfits.isPending} onPress={() => {
          const outfitIds = [...bulkIds].join(',');
          stopSelecting();
          router.push({ pathname: '/poll-create', params: { outfitIds } });
        }} style={{ flex: 1 }}/>}
        {mode === 'garments'
          ? <AppButton compact icon="trash" title={t('Xoá {0} món', bulkIds.size)} variant="destructive" disabled={bulkIds.size === 0} loading={bulkDelete.isPending} onPress={confirmBulkDelete} style={{ flex: 1 }}/>
          : <AppButton compact icon="trash" title={t('Xoá {0} outfit', bulkIds.size)} variant="destructive" disabled={bulkIds.size === 0} loading={bulkDeleteOutfits.isPending} onPress={confirmBulkDeleteOutfits} style={{ flex: 1 }}/>}
      </SelectionBar>}
      <FilterSheet
        visible={filterOpen}
        title={mode === 'garments' ? t('Lọc món đồ') : t('Lọc outfit')}
        sections={filterSections}
        value={searchFilter}
        onChange={(id) => {
          if (mode === 'garments') setCategory(id as CategoryFilter);
          else setOutfitFilter(id as OutfitFilter);
        }}
        onClose={() => setFilterOpen(false)}/>

      <ExtractConfirmSheet
        key={extractSheet.item?.id}
        kind={extractSheet.item?.kind ?? 'outfit'}
        asset={extractSheet.item?.asset ?? null}
        visible={extractSheet.visible}
        credits={credits.data}
        maxItems={Math.min(extractLimit, remainingSlots)}
        onClose={extractSheet.hide}
        onClosed={extractSheet.clear}
        onSkip={extractSheet.item ? () => {
          if (!extractSheet.item) return;
          removePhoto(extractSheet.item);
          extractSheet.hide();
        } : undefined}
        language={language}
        onConfirm={(singleCategory, count) => {
          const draft = extractSheet.item;
          if (!draft || confirmGuard.current || extracting) return;
          confirmGuard.current = true;
          extractSheet.hide();
          setMessage(null);
          extract.mutate({ draft, baseTotal: garmentTotal, category: singleCategory, count });
        }}
      />
      {garmentSheet.item && <GarmentEditor
        key={garmentSheet.item.id}
        garment={garmentSheet.item}
        setItems={garmentSheet.item.attributes?.setId
          ? garmentItems.filter((item) => item.id !== garmentSheet.item?.id && item.attributes?.setId === garmentSheet.item?.attributes?.setId)
          : []}
        onOpenGarment={(item) => garmentSheet.show(item)}
        visible={garmentSheet.visible}
        onClose={garmentSheet.hide}
        onClosed={garmentSheet.clear}
        onDone={setMessage}
        onMix={(item) => { garmentSheet.hide(); startSelecting('pick'); setPickedIds([item.id]); }}
      />}
      {outfitSheet.item && <OutfitEditor
        key={outfitSheet.item.id}
        outfit={outfitSheet.item}
        visible={outfitSheet.visible}
        origin={outfitSheet.origin}
        title={outfitItems.find(item => item.id === outfitSheet.item?.id)?.title ?? outfitSheet.item.title ?? localTitles?.[outfitSheet.item.id] ?? ''}
        policy={policies.find((policy) => policy.outfitId === outfitSheet.item?.id)}
        garments={garmentItems}
        social={social.data}
        onClose={outfitSheet.hide}
        onClosed={outfitSheet.clear}
        onDone={setMessage}
      />}
    </View>
  );
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
    onPress={onPress}
    scaleTo={0.94}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full, borderWidth: 1, borderColor: active ? brand.primary : colors.separator, backgroundColor: active ? brand.primary : colors.surface }}>
    {/* Độ đậm giữ nguyên khi đổi trạng thái để chip không đổi bề rộng (Android). */}
    <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
  </PressableScale>;
}

function ExtractConfirmSheet({ kind, asset, visible, credits, maxItems, onClose, onClosed, onConfirm, onSkip, language }: {
  kind: ExtractPhotoKind;
  asset: ImagePicker.ImagePickerAsset | null;
  visible: boolean;
  credits: CreditStatus | undefined;
  maxItems: number;
  onClose: () => void;
  onClosed: () => void;
  onConfirm: (singleCategory: GarmentCategory | null, count: number) => void;
  onSkip?: () => void;
  language: WardrobeLanguage;
}) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  const single = kind === 'single';
  // Loại đồ của món cần thêm (chỉ ở chế độ thêm 1 món).
  const [singleCategory, setSingleCategory] = useState<GarmentCategory>('tops');
  // Số món muốn tách (chế độ cả bộ); null = mặc định lấy hết hạn mức.
  const [chosenCount, setChosenCount] = useState<number | null>(null);
  // Chữ đang gõ trong ô số (cho phép xoá trống tạm thời); rời ô thì về số hợp lệ.
  const [countDraft, setCountDraft] = useState<string | null>(null);
  const noCredits = Boolean(credits && !credits.unlimited && (credits.remaining ?? 0) <= 0);
  const limit = Math.min(single ? 1 : maxItems, maxItems, credits && !credits.unlimited ? credits.remaining ?? 0 : Number.MAX_SAFE_INTEGER);
  const notInPlan = !single && maxItems <= 0;
  const count = Math.max(1, Math.min(chosenCount ?? limit, limit));
  // Báo trước khi tách (bước tốn lượt) nếu ảnh này đã từng được thêm vào tủ. Lỗi mạng thì im lặng bỏ qua.
  const duplicate = useQuery({
    queryKey: ['duplicate-check', asset?.uri],
    enabled: single && visible && Boolean(asset),
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async ({ signal }) => {
      const form = new FormData();
      form.append('file', imageUploadFile(await shrinkForUpload(asset!, DUPLICATE_CHECK_EDGE), 'garment.jpg'));
      const result = await apiRequest<{ matches: { id: string; name: string }[] }>('/api/garments/duplicate-check', { method: 'POST', body: form, signal });
      return result.matches;
    },
  });
  const duplicates = duplicate.data ?? [];
  const canConfirm = Boolean(asset) && !noCredits && credits !== undefined && limit > 0;
  const confirm = () => onConfirm(single ? singleCategory : null, single ? 1 : count);
  return <BottomSheet visible={visible} title={single ? copy.reviewSingle : copy.reviewOutfit} onClose={onClose} onClosed={onClosed}>
    {asset && <Image source={{ uri: asset.uri }} style={{ width: '100%', height: 260, borderRadius: radius.lg, backgroundColor: colors.surface }} contentFit="contain"/>}
    {duplicates.length > 0 && <Notice tone="info" text={t('Ảnh này giống món “{0}” đã có trong tủ. Bạn vẫn có thể thêm tiếp.', duplicates.map((item) => item.name).join('”, “'))}/>}
    {single && <View style={{ gap: spacing.xs }}>
      <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>{copy.chooseCategory}</AppText>
      <GuideTarget id={visible && canConfirm ? 'add-category' : undefined} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categoryValues.map((value) => <Chip key={value} label={copy.categories[value]} active={singleCategory === value} onPress={() => setSingleCategory(value)}/>)}
      </GuideTarget>
    </View>}
    <View style={{ gap: spacing.xs }}>
      {!single && limit > 1 && <View style={{ gap: spacing.xs }}>
        <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>{copy.countLabel}</AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <CountStepButton icon="minus" label={copy.decrease} disabled={count <= 1} onPress={() => { setCountDraft(null); setChosenCount(count - 1); }}/>
          <TextInput
            value={countDraft ?? String(count)}
            onChangeText={(text) => {
              const digits = text.replace(/[^0-9]/g, '');
              setCountDraft(digits);
              if (digits !== '') setChosenCount(Math.max(1, Math.min(Number(digits), limit)));
            }}
            onBlur={() => setCountDraft(null)}
            onSubmitEditing={() => setCountDraft(null)}
            keyboardType="number-pad"
            returnKeyType="done"
            maxLength={2}
            selectTextOnFocus
            accessibilityLabel={copy.countLabel}
            accessibilityHint={copy.countRange(limit)}
            style={{ width: 64, height: 44, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 18, fontWeight: '700', textAlign: 'center', fontVariant: ['tabular-nums'], padding: 0 }}
          />
          <CountStepButton icon="plus" label={copy.increase} disabled={count >= limit} onPress={() => { setCountDraft(null); setChosenCount(count + 1); }}/>
        </View>
      </View>}
      {notInPlan && <AppText variant="body">{copy.notInPlan}</AppText>}
      <AppText variant="subhead" style={{ fontWeight: '700', color: colors.label }}>
        {credits === undefined ? copy.checking : credits.unlimited ? copy.unlimited : copy.credits(credits.remaining ?? 0)}
      </AppText>
    </View>
    {noCredits && <AppText variant="subhead" style={{ color: colors.destructive }}>{copy.noCredits}</AppText>}
    <GuideTarget id={visible && single && canConfirm ? 'add-extract' : undefined} press={confirm}>
      <AppButton title={single ? copy.confirmSingle : copy.confirmOutfit} disabled={!canConfirm} onPress={confirm}/>
    </GuideTarget>
    {!!onSkip && <AppButton title={intakeCopy[language].skip} variant="secondary" onPress={onSkip}/>}
    <AppButton title={copy.cancel} variant="secondary" onPress={onClose}/>
  </BottomSheet>;
}

/** Nút tròn tăng/giảm số món muốn tách (vùng chạm 44pt). */
function CountStepButton({ icon, label, disabled, onPress }: { icon: 'plus' | 'minus'; label: string; disabled: boolean; onPress: () => void }) {
  const colors = useColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ disabled }}
    disabled={disabled}
    onPress={onPress}
    style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.separator, opacity: disabled ? 0.4 : 1 }}>
    <AppIcon name={icon} size={18} color={colors.label}/>
  </PressableScale>;
}

function GarmentEditor({ garment, setItems, visible, onClose, onClosed, onDone, onOpenGarment, onMix }: {
  garment: Garment;
  /** Các món khác tách từ cùng một ảnh outfit (cùng bộ gốc). */
  setItems: Garment[];
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onDone: (message: string) => void;
  onOpenGarment: (garment: Garment) => void;
  /** Chọn món này làm món đầu tiên để phối với các món khác. */
  onMix: (garment: Garment) => void;
}) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [name, setName] = useState(garment.name);
  const [category, setCategory] = useState<GarmentCategory>(garment.category);
  const [viewing, setViewing] = useState<string | null>(null);
  const trimmed = name.trim();
  const changed = trimmed !== garment.name || category !== garment.category;
  const save = useMutation({
    mutationFn: () => apiRequest<Garment>('/api/garments/' + encodeURIComponent(garment.id), {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed, category }),
    }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      onDone(t('Đã lưu thay đổi cho món đồ.'));
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest<void>('/api/garments/' + encodeURIComponent(garment.id), { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['garments'] });
      onDone(t('Đã xoá món đồ.'));
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;
  return <BottomSheet visible={visible} title={t('Sửa món đồ')} onClose={onClose} onClosed={onClosed} dismissable={!busy}>
    <ImageViewerModal uri={viewing} title={garment.name} onClose={() => setViewing(null)}/>
    <Pressable accessibilityRole="imagebutton" accessibilityLabel={t('Xem ảnh toàn màn hình')} onPress={() => setViewing(garment.frontProcessedUrl || garment.frontOriginalUrl)}>
      <Image source={protectedImageSource(garment.frontProcessedUrl || garment.frontOriginalUrl, session?.access_token, 320)} style={{ width: '100%', height: 220, borderRadius: radius.lg, backgroundColor: colors.surface }} contentFit="contain"/>
    </Pressable>
    <AppButton title={t('Phối với món khác')} icon="sparkles" variant="secondary" disabled={busy} onPress={() => onMix(garment)}/>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{t('Tên món đồ')}</AppText>
      <TextInput
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder={t('Ví dụ: Áo sơ mi trắng')}
        placeholderTextColor={colors.secondaryLabel}
        returnKeyType="done"
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
    </View>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{t('Loại đồ')}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {categoryValues.map((value) => <Chip key={value} label={categoryNames[value]} active={category === value} onPress={() => setCategory(value)}/>)}
      </View>
    </View>
    {setItems.length > 0 && <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{t('Cùng bộ gốc ({0} món)', setItems.length + 1)}</AppText>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {setItems.map((item) => <PressableScale
          key={item.id}
          accessibilityRole="button"
          accessibilityLabel={t('Mở ') + item.name}
          disabled={busy}
          onPress={() => onOpenGarment(item)}
          style={{ width: 72, gap: 4 }}>
          <Image source={protectedImageSource(item.frontProcessedUrl || item.frontOriginalUrl, session?.access_token, 320)} style={{ width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.surface }} contentFit="contain"/>
          <AppText variant="caption" numberOfLines={1} style={{ color: colors.label }}>{item.name}</AppText>
        </PressableScale>)}
      </ScrollView>
    </View>}
    {error && <Notice tone="error" text={error instanceof Error ? error.message : t('Không thể cập nhật món đồ.')}/>}
    <AppButton title={t('Lưu thay đổi')} loading={save.isPending} disabled={!changed || !trimmed || busy} onPress={() => save.mutate()}/>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={() => showDialog(t('Xoá món đồ?'), t('Món đồ sẽ bị xoá khỏi tủ.'), [
        { text: t('Huỷ'), style: 'cancel' },
        { text: t('Xoá'), style: 'destructive', onPress: () => remove.mutate() },
      ])}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 }}>
      {remove.isPending ? <ActivityIndicator color={colors.destructive}/> : <AppIcon name="trash" size={18} color={colors.destructive}/>}
      <AppText variant="headline" style={{ color: colors.destructive }}>{t('Xoá món đồ')}</AppText>
    </Pressable>
  </BottomSheet>;
}

function OutfitCard({ outfit, width, title, checked, onOpen, onHold }: {
  outfit: SavedOutfit;
  width: number;
  title: string;
  /** Đang ở chế độ chọn nhiều: thẻ thành ô tích. */
  checked?: boolean;
  onOpen: (node: HostInstance | null) => void;
  onHold: () => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const imageRef = useRef<HostInstance>(null);
  return <PressableScale
    accessibilityRole={checked === undefined ? 'button' : 'checkbox'}
    accessibilityState={checked === undefined ? undefined : { checked }}
    accessibilityLabel={checked === undefined ? t('Sửa outfit') : title}
    onLongPress={onHold}
    delayLongPress={350}
    accessibilityActions={checked === undefined ? [{ name: 'longpress', label: t('Chọn nhiều') }] : undefined}
    onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'longpress') onHold(); }}
    onPress={() => onOpen(imageRef.current)}
    style={{ width, gap: spacing.sm, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)', borderWidth: 2, borderColor: checked ? brand.primary : 'transparent' }}>
    {checked !== undefined && <View style={{ position: 'absolute', top: spacing.sm + 4, left: spacing.sm + 4, zIndex: 1 }}>
      <AppIcon name={checked ? 'checkboxOn' : 'checkboxOff'} size={24} color={brand.primary}/>
    </View>}
    {/* Đang chọn nhiều thì chạm ở đâu trên thẻ cũng là chọn, không vuốt đổi góc ảnh. */}
    <View ref={imageRef} pointerEvents={checked === undefined ? 'auto' : 'none'} collapsable={false}>
      <OutfitAngles compact front={outfit.frontImageUrl} back={outfit.backImageUrl}/>
    </View>
    <View style={{ paddingHorizontal: spacing.xs, paddingBottom: spacing.xs }}>
      <AppText variant="headline" numberOfLines={1}>{title}</AppText>
    </View>
  </PressableScale>;
}

/** Tỉ lệ ảnh outfit máy chủ tạo (4:5). */
const OUTFIT_ASPECT = 4 / 5;

function OutfitEditor({ outfit, visible, origin, title: initialTitle, policy, social, garments, onClose, onClosed, onDone }: {
  outfit: SavedOutfit;
  /** Tủ đồ đang có, để hiện danh sách đồ đã phối trong outfit. */
  garments: Garment[];
  visible: boolean;
  /** Khung ảnh của thẻ vừa chạm, để ảnh phóng ra từ đó. */
  origin: Rect | null;
  onClosed: () => void;
  title: string;
  policy: OutfitPolicy | undefined;
  social: SocialSnapshot | undefined;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const { height: windowHeight } = useWindowDimensions();
  const groups = social?.groups ?? [];
  const initialVisibility: OutfitVisibility = policy?.visibility ?? social?.me.defaultVisibility ?? 'private';
  const [title, setTitle] = useState(initialTitle);
  const [originalTitle] = useState(initialTitle);
  // L31: chỉ coi quyền xem là đã đổi khi người dùng tự chọn. Trước đây giá trị đầu được chốt lúc mở,
  // nên mở trước khi /api/social tải xong rồi lưu tên cũng ghi đè quyền xem thành "Chỉ mình tôi".
  const [pickedVisibility, setPickedVisibility] = useState<OutfitVisibility | null>(null);
  const [pickedGroupIds, setPickedGroupIds] = useState<string[] | null>(null);
  const visibility = pickedVisibility ?? initialVisibility;
  const groupIds = pickedGroupIds ?? policy?.groupIds ?? [];
  const [viewing, setViewing] = useState<string | null>(null);
  // Bài KOC cần mở sau khi sheet đóng xong (sheet là Modal nên màn mới sẽ bị che nếu mở ngay).
  const openAfterClose = useRef<string | null>(null);
  const policyChanged = Boolean(social) && (pickedVisibility !== null || pickedGroupIds !== null)
    && (visibility !== initialVisibility || (pickedVisibility !== null && !policy) || groupIds.slice().sort().join(',') !== (policy?.groupIds ?? []).slice().sort().join(','));
  // T16: chuyển sang "Chỉ mình tôi" hay xoá outfit thì máy chủ gỡ luôn các bình chọn của mình dùng outfit này.
  const pollsUsing = social ? social.polls.filter((poll) => poll.owner.id === social.me.id && poll.outfits.some((item) => item.id === outfit.id)).length : 0;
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
        void storeSocialSnapshot(queryClient, snapshot);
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
      onDone(t('Đã lưu thay đổi cho outfit.'));
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiRequest<{ deleted: boolean }>('/api/generations/outfits/' + encodeURIComponent(outfit.id), { method: 'DELETE' }),
    onSuccess: async () => {
      await removeOutfitTitle(outfit.id);
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      if (pollsUsing > 0) void queryClient.invalidateQueries({ queryKey: ['social'] });
      onDone(t('Đã xoá outfit.'));
      onClose();
    },
  });
  const busy = save.isPending || remove.isPending;
  const error = save.error ?? remove.error;

  const kocEnabled = useFeature('koc');
  const handleClosed = () => {
    const postId = openAfterClose.current;
    openAfterClose.current = null;
    onClosed();
    if (postId) router.push(kocPostHref(postId));
  };

  return <BottomSheet visible={visible} title={t('Sửa outfit')} onClose={onClose} onClosed={handleClosed} dismissable={!busy}
    hero={origin ? { source: protectedImageSource(outfit.frontImageUrl, session?.access_token, 320), from: origin, aspect: OUTFIT_ASPECT } : null}>
    <ImageViewerModal uri={viewing} title="Outfit" onClose={() => setViewing(null)}/>
    <View style={{ width: '100%', paddingVertical: spacing.xs }}>
      <HeroAnchor image={{ aspect: OUTFIT_ASPECT, maxHeight: Math.round(windowHeight * 0.45) }}>
        <OutfitAngles front={outfit.frontImageUrl} back={outfit.backImageUrl} maxHeight={Math.round(windowHeight * 0.45)} onPressImage={(uri) => setViewing(uri)}/>
      </HeroAnchor>
    </View>
    <AppText variant="caption">{outfit.garmentIds.length + (outfit.kocItems?.length ?? 0)}{' '}{t('món ·')}{' '}{new Date(outfit.createdAt).toLocaleDateString(appLocale())}</AppText>
    <OutfitGarmentList garmentIds={outfit.garmentIds} kocItems={outfit.kocItems} garments={garments} accessToken={session?.access_token}/>
    {kocEnabled && outfit.inspiration && <OutfitInspirationRow
      outfitId={outfit.id}
      inspiration={outfit.inspiration}
      onOpenPost={(postId) => { openAfterClose.current = postId; onClose(); }}/>}
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption">{t('Tên bộ đồ')}</AppText>
      <TextInput
        value={title}
        onChangeText={setTitle}
        maxLength={60}
        placeholder={outfit.backImageUrl ? t('Outfit hai góc') : t('Outfit góc trước')}
        placeholderTextColor={colors.secondaryLabel}
        returnKeyType="done"
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
    </View>
    {social
      ? <View style={{ gap: spacing.xs }}>
          <AppText variant="caption">{t('Ai được xem outfit này')}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {visibilityOptions.filter((option) => option.value !== 'groups' || groups.length > 0).map((option) => <Chip key={option.value} label={option.label} active={visibility === option.value} onPress={() => setPickedVisibility(option.value)}/>)}
          </View>
          {visibility === 'groups' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }}>
            {groups.map((group) => <Chip key={group.id} label={group.name} active={groupIds.includes(group.id)} onPress={() => setPickedGroupIds(groupIds.includes(group.id) ? groupIds.filter((id) => id !== group.id) : [...groupIds, group.id])}/>)}
          </View>}
          {needsGroup && <AppText variant="caption" style={{ color: colors.destructive }}>{t('Chọn ít nhất một nhóm.')}</AppText>}
        </View>
      : <AppText variant="caption">{t('Chưa tải được quyền xem outfit này.')}</AppText>}
    {error && <Notice tone="error" text={error instanceof Error ? error.message : t('Không thể cập nhật outfit.')}/>}
    <AppButton title={t('Lưu thay đổi')} loading={save.isPending} disabled={!changed || needsGroup || busy} onPress={() => {
      if (policyChanged && visibility === 'private' && pollsUsing > 0) {
        showDialog(t('Chuyển outfit sang "Chỉ mình tôi"?'), t('{0} bình chọn của bạn đang dùng outfit này sẽ bị xoá cùng các lượt chọn.', pollsUsing), [
          { text: t('Huỷ'), style: 'cancel' },
          { text: t('Vẫn lưu'), style: 'destructive', onPress: () => save.mutate() },
        ]);
      } else save.mutate();
    }}/>
    <Pressable
      accessibilityRole="button"
      disabled={busy}
      onPress={() => showDialog(t('Xoá outfit?'), pollsUsing > 0
        ? t('Outfit sẽ bị xoá khỏi danh sách.') + ' ' + t('{0} bình chọn của bạn đang dùng outfit này cũng sẽ bị gỡ.', pollsUsing)
        : t('Outfit sẽ bị xoá khỏi danh sách.'), [
        { text: t('Huỷ'), style: 'cancel' },
        { text: t('Xoá'), style: 'destructive', onPress: () => remove.mutate() },
      ])}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: 44 }}>
      {remove.isPending ? <ActivityIndicator color={colors.destructive}/> : <AppIcon name="trash" size={18} color={colors.destructive}/>}
      <AppText variant="headline" style={{ color: colors.destructive }}>{t('Xoá outfit')}</AppText>
    </Pressable>
  </BottomSheet>;
}

function InsightTeaser({ icon, title, text, onPress }: { icon: 'wardrobe' | 'grid' | 'people'; title: string; text?: string; onPress: () => void }) {
  const colors = useColors();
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
