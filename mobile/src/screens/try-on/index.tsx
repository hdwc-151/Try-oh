import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image, type ImageProps } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, FlatList, Pressable, ScrollView, TextInput, View, useWindowDimensions, type ViewStyle, type HostInstance } from 'react-native';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Animated, { FadeIn, FadeOut, LinearTransition, ZoomIn, ZoomOut } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { DotMatrixRingLoader } from '@/components/dot-matrix-ring-loader';
import { FLY_MS, useFlyToTray } from '@/components/fly-to-tray';
import { GuideTarget } from '@/components/guide/guide-target';
import { Notice } from '@/components/notice';
import { OutfitAngles } from '@/components/outfit-angles';
import { PressableScale } from '@/components/pressable-scale';
import { PreviewableImage } from '@/components/previewable-image';
import { RevealOverlay } from '@/components/reveal-overlay';
import { WeatherCard } from '@/components/weather-card';
import { useShake } from '@/hooks/use-shake';
import { useChromeScroll } from '@/providers/chrome-provider';
import { haptic } from '@/services/haptics';
import { pickOutfit } from '@/services/outfit-picker';
import { clashes, conflictNotice, conflictsOf, inConflicts, type PickRequest } from '@/services/outfit-rules';
import { DEFAULT_WEATHER_INPUT, fetchOutfitSuggestions, getDefaultVibe, toWeatherInput, type RecommendedOutfit, type Vibe } from '@/services/recommendation';
import type { WeatherNow } from '@/services/weather';
import { router, useFocusEffect } from 'expo-router';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useGarmentCatalog } from '@/hooks/use-garment-catalog';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, apiRequest, protectedImageSource } from '@/services/api-client';
import { generateTryOn, resumeTryOn } from '@/services/generation-api';
import { fetchKocPost, kocKeys, kocPostHref } from '@/services/koc-api';
import { imageUploadFile, shrinkForUpload } from '@/services/image-upload';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { categoryNames } from '@/screens/wardrobe';
import { PersonImageHistoryStrip } from '@/components/person-image-history';
import { clearPendingGeneration, readPendingGeneration, readTryOnSelection, writePendingGeneration, writeTryOnSelection, type TryOnSelection } from '@/services/device-store';
import type { PendingGeneration } from '../../../../src/shared/pending-generation';
import { photoIssueMessage } from '../../../../src/shared/photo-issue';
import { isSampleLookId, sampleLookImagePath } from '../../../../src/shared/sample-closet/catalog';
import type { Garment, GarmentCategory, KocFeedItem, KocFeedProduct, LivePreviewStatus, PageResponse, PersonImage, PersonImageHistory, PersonImageHistoryItem, PlanSnapshot, SavedOutfit, TryOnResult } from '@/types/api';
import { featureFlagsKey, useFeatureFlags } from '@/hooks/use-feature-flags';
import { t } from '@/i18n';
import { showDialog } from '@/components/app-dialog';

/** Bề ngang thẻ món đồ trong dải chọn đồ (cố định để danh sách ngang tính vị trí không cần đo). */
const GARMENT_CARD_WIDTH = 112;

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

type TryOnNotice = { tone: 'success' | 'info'; text: string };

/** Món KOC thử được: còn bán và có ảnh sản phẩm. */
type KocTrayItem = KocFeedItem & { product: KocFeedProduct & { imageUrl: string } };
const isKocTrayItem = (item: KocFeedItem): item is KocTrayItem => Boolean(item.product?.imageUrl);
/** Món trong tủ đi cùng món KOC được không: không trùng ô (trừ phụ kiện) và không vướng đồ một mảnh. */
const fitsWithKoc = (category: GarmentCategory | null | undefined, kocCategories: readonly (GarmentCategory | null | undefined)[]) =>
  !(category && category !== 'accessories' && kocCategories.includes(category)) && !clashes(category, kocCategories);

/**
 * `kocPostId`: id bài KOC từ nút "Phối lại" (tham số của tab). Màn mở khay "Từ bài KOC" rồi gọi
 * `onKocPostConsumed` để xoá tham số, quay lại tab sau không thêm lại món.
 */
export function TryOnScreen({ onOpenWardrobe, active = true, kocPostId, onKocPostConsumed, sampleLookId, onSampleLookConsumed, pickedGarmentIds, onPickedGarmentsConsumed }: {
  /** Có `pick` thì mở Tủ đồ ở chế độ chọn đồ để phối, chọn sẵn các món đó. */
  onOpenWardrobe?: (pick?: PickRequest) => void;
  active?: boolean;
  kocPostId?: string;
  onKocPostConsumed?: () => void;
  /** "Bộ phối sẵn" chọn ở Tủ đồ mẫu (tham số của tab): mặc riêng cả bộ, bỏ các món đang chọn. */
  sampleLookId?: string;
  onSampleLookConsumed?: () => void;
  /** Id các món vừa chọn bên Tủ đồ, cách nhau dấu phẩy (tham số của tab). */
  pickedGarmentIds?: string;
  onPickedGarmentsConsumed?: () => void;
} = {}) {
  const colors = useColors();
  const brand = useBrandColors();
  const { width: windowWidth } = useWindowDimensions();
  // Admin tắt "Thử đồ trực tiếp" / "Gợi ý outfit" (trang admin → Tính năng) thì ẩn lối vào.
  const features = useFeatureFlags();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  // Khay "Từ bài KOC": món tạm, chọn riêng với tủ đồ, không lưu vào tủ và không tính vào giới hạn tủ đồ.
  // kocSelected null = bài vừa mở, chờ tải xong thì tự chọn các món thử được.
  const [kocParamSeen, setKocParamSeen] = useState<string | undefined>(undefined);
  const [kocTrayId, setKocTrayId] = useState<string | null>(null);
  const [kocSelected, setKocSelected] = useState<number[] | null>(null);
  const [creditInspiration, setCreditInspiration] = useState(true);
  if (kocPostId !== kocParamSeen) {
    setKocParamSeen(kocPostId);
    if (kocPostId && kocPostId !== kocTrayId) {
      setKocTrayId(kocPostId);
      setKocSelected(null);
      setCreditInspiration(true);
    }
  }
  useEffect(() => { if (kocPostId) onKocPostConsumed?.(); }, [kocPostId, onKocPostConsumed]);
  const [sampleLook, setSampleLook] = useState<string | null>(null);
  const [lookParamSeen, setLookParamSeen] = useState<string | undefined>(undefined);
  if (sampleLookId !== lookParamSeen) {
    setLookParamSeen(sampleLookId);
    if (sampleLookId && isSampleLookId(sampleLookId)) {
      setSampleLook(sampleLookId);
      setSelected([]);
      setKocTrayId(null);
      setKocSelected(null);
    }
  }
  useEffect(() => { if (sampleLookId) onSampleLookConsumed?.(); }, [sampleLookId, onSampleLookConsumed]);
  // Chọn món trong tủ hoặc từ bài KOC thì bỏ bộ phối sẵn (bộ mặc riêng).
  if (sampleLook && (selected.length > 0 || kocTrayId)) setSampleLook(null);
  const sampleLookRef = useRef(sampleLook);
  useEffect(() => { sampleLookRef.current = sampleLook; }, [sampleLook]);
  // Lựa chọn mới nhất cho lần lắc máy đang chờ máy chủ (không ghi đè nếu người dùng đã chọn lại).
  const selectedRef = useRef(selected);
  useEffect(() => { selectedRef.current = selected; }, [selected]);
  const kocTrayIdRef = useRef(kocTrayId);
  useEffect(() => { kocTrayIdRef.current = kocTrayId; }, [kocTrayId]);
  const [notice, setNotice] = useState<TryOnNotice | null>(null);
  // Món vừa chọn bên Tủ đồ (cách nhau dấu phẩy): thay cho các món trong tủ đang phối, giữ món từ bài KOC.
  const [pickedParamSeen, setPickedParamSeen] = useState<string | undefined>(undefined);
  const [pickedPending, setPickedPending] = useState(false);
  if (pickedGarmentIds !== pickedParamSeen) {
    setPickedParamSeen(pickedGarmentIds);
    if (pickedGarmentIds) {
      setSelected(pickedGarmentIds.split(',').filter(Boolean));
      setPickedPending(true);
      setSampleLook(null);
    }
  }
  useEffect(() => { if (pickedGarmentIds) onPickedGarmentsConsumed?.(); }, [pickedGarmentIds, onPickedGarmentsConsumed]);
  // Nâng state dịp và thời tiết để lắc máy dùng đúng dữ liệu hiển thị trên thẻ
  const [occasion, setOccasion] = useState<Vibe>(getDefaultVibe);
  const [currentWeather, setCurrentWeather] = useState<WeatherNow | null>(null);
  // Cuộn xuống thu header và thanh tab, cuộn lên thì hiện lại.
  const onChromeScroll = useChromeScroll();
  // Bộ máy chủ đã đưa ra qua các lần lắc (theo tính chất + thời tiết): lần lắc sau xin bộ khác các bộ này.
  const shakeShownRef = useRef<{ context: string; ids: string[] }>({ context: '', ids: [] });
  // Phải tích lại mỗi khi đổi ảnh toàn thân, giống bản web.
  const [privacyConsent, setPrivacyConsent] = useState(false);
  // Tắt: nền studio xám trơn. Bật: giữ nguyên bối cảnh trong ảnh gốc.
  // Giữ dáng của ảnh gốc, chỉnh riêng cho góc trước và góc sau (giống web).
  const [preservePoseFront, setPreservePoseFront] = useState(true);
  const [preservePoseBack, setPreservePoseBack] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  // Lọc lưới chọn đồ theo loại; 'all' là tất cả.
  const [categoryFilter, setCategoryFilter] = useState<Garment['category'] | 'all'>('all');
  // Ảnh trước khi có kết quả mới: phủ lên rồi bị "quét" đi để lộ outfit mới.
  const [revealFrom, setRevealFrom] = useState<string | null>(null);
  const clearReveal = useCallback(() => setRevealFrom(null), []);
  const { rootRef, trayRef, counterRef, counterStyle, fly, layer: flyLayer } = useFlyToTray();
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const person = useQuery({ queryKey: ['person-image'], queryFn: () => apiRequest<{ item: PersonImage | null }>('/api/person-image') });
  const garments = useGarmentCatalog();
  const results = useQuery({ queryKey: ['try-on-results'], queryFn: () => apiRequest<{ items: TryOnResult[] }>('/api/generations/results') });
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => apiRequest<PlanSnapshot>('/api/plans') });
  // Số outfit đã lưu: mục Outfit đầy thì không cho tạo góc trước (giống web), tránh mất lượt cho ảnh
  // không lưu được. Tạo ảnh xong sẽ tự tải lại vì cùng tiền tố khoá 'saved-outfits'.
  const savedOutfitCount = useQuery({
    queryKey: ['saved-outfits', 'count'],
    queryFn: () => apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?limit=1&offset=0').then((page) => page.total),
  });
  // Lỗi ở đây không chặn phòng thử: chỉ ẩn nút thử trực tiếp.
  const livePreview = useQuery({ queryKey: ['live-preview-status'], queryFn: () => apiRequest<LivePreviewStatus>('/api/live-preview/status') });
  const livePreviewOn = features.live_preview && Boolean(livePreview.data?.enabled);
  // Cùng khoá với màn chi tiết bài KOC: vừa xem bài xong thì khay hiện ngay.
  const kocPost = useQuery({
    queryKey: kocKeys.post(kocTrayId ?? ''),
    queryFn: () => fetchKocPost(kocTrayId ?? ''),
    enabled: Boolean(kocTrayId),
  });
  const garmentItems = useMemo(() => garments.data?.pages.flatMap((page) => page.items) ?? [], [garments.data?.pages]);
  const selectedGarmentIds = selected.filter((id) => garmentItems.some((item) => item.id === id));
  const kocTrayPost = kocTrayId ? kocPost.data ?? null : null;
  const kocTrayItems = kocTrayPost?.items.filter(isKocTrayItem) ?? [];
  const kocUnavailableCount = (kocTrayPost?.items.length ?? 0) - kocTrayItems.length;
  const kocSelectedItems = kocTrayItems.filter((item) => kocSelected?.includes(item.position));
  const kocSelectedCategories = kocSelectedItems.map((item) => item.category);
  const categoryOfGarment = (id: string) => garmentItems.find((item) => item.id === id)?.category;
  const kocCount = kocSelectedItems.length;
  // Món KOC tính chung vào giới hạn món mỗi lần phối của gói (không tính vào giới hạn tủ đồ).
  const totalSelected = selectedGarmentIds.length + kocCount + (sampleLook ? 1 : 0);
  // Bộ từ lắc máy hoặc gợi ý thời tiết: giữ nguyên món KOC đang chọn, chỉ lấy món trong tủ khác loại và còn chỗ.
  const fitAroundKoc = (ids: readonly string[], cap: number) => {
    if (kocCount === 0) return ids.slice(0, cap);
    return ids.filter((id) => fitsWithKoc(categoryOfGarment(id), kocSelectedCategories)).slice(0, Math.max(0, cap - kocCount));
  };
  // Bài vừa tải xong: chọn sẵn các món thử được, ưu tiên món KOC; món trong tủ vướng loại hoặc vượt giới hạn thì bỏ bớt và báo rõ.
  if (kocTrayId && kocSelected === null && kocTrayPost && plans.data && garments.data) {
    const cap = plans.data.current.entitlements.selectedGarments;
    const picked: KocTrayItem[] = [];
    for (const item of kocTrayItems) {
      if (picked.length >= cap) break;
      if (!clashes(item.category, picked.map((entry) => entry.category))) picked.push(item);
    }
    const pickedCategories = picked.map((item) => item.category);
    const kept = selectedGarmentIds
      .filter((id) => fitsWithKoc(categoryOfGarment(id), pickedCategories))
      .slice(0, Math.max(0, cap - picked.length));
    setKocSelected(picked.map((item) => item.position));
    if (kept.length !== selectedGarmentIds.length) setSelected(kept);
    if (picked.length > 0) {
      setNotice({
        tone: 'info',
        text: t('Đã thêm ') + picked.length + t(' món từ bài KOC.')
          + (kept.length !== selectedGarmentIds.length ? t(' Một số món trong tủ đã được bỏ bớt cho vừa bộ.') : ''),
      });
    }
  }
  // Món vừa chọn bên Tủ đồ được ưu tiên như khi chạm ở đây: món KOC vướng đồ một mảnh thì nhường chỗ.
  if (pickedPending && plans.data && garments.data && !(kocTrayId && kocSelected === null)
    && (selectedGarmentIds.length === selected.length || !garments.hasNextPage)) {
    const categories = selectedGarmentIds.map(categoryOfGarment);
    const keptKoc = kocSelectedItems.filter((item) => !clashes(item.category, categories));
    const fitted = selectedGarmentIds.slice(0, Math.max(0, plans.data.current.entitlements.selectedGarments - keptKoc.length));
    setPickedPending(false);
    if (keptKoc.length !== kocCount) {
      setKocSelected(keptKoc.map((item) => item.position));
      setNotice({ tone: 'info', text: conflictNotice(categories.includes('onepiece') ? 'onepiece' : 'tops') });
    }
    if (fitted.length !== selectedGarmentIds.length) {
      setSelected(fitted);
      setNotice({ tone: 'info', text: t('Một số món trong tủ đã được bỏ bớt cho vừa bộ.') });
    }
  }
  const searchTerm = normalize(deferredSearch);
  const matchedGarments = useMemo(() => garmentItems.filter((item) =>
    (categoryFilter === 'all' || item.category === categoryFilter)
    && (!searchTerm || normalize(item.name + ' ' + categoryNames[item.category]).includes(searchTerm))),
  [garmentItems, searchTerm, categoryFilter]);
  // Món đang chọn đứng đầu danh sách theo thứ tự đã chọn, bỏ chọn thì về lại chỗ cũ.
  const visibleGarments = useMemo(() => {
    const chosen = selected.map((id) => matchedGarments.find((item) => item.id === id)).filter((item): item is Garment => Boolean(item));
    return chosen.length > 0 ? [...chosen, ...matchedGarments.filter((item) => !selected.includes(item.id))] : matchedGarments;
  }, [matchedGarments, selected]);
  // Chỉ hiện các loại đang có trong tủ, theo thứ tự mặc từ trên xuống.
  const presentCategories = useMemo(() => (['tops', 'outerwear', 'onepiece', 'bottoms', 'shoes', 'accessories'] as const)
    .filter((category) => garmentItems.some((item) => item.category === category)), [garmentItems]);
  // Đang tìm thì tải nốt các trang còn lại để không bỏ sót món ở cuối tủ.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = garments;
  // Bộ được gợi ý/áp dụng có thể chứa món ở trang chưa tải: tải nốt để không bỏ rơi món đó.
  const selectionUnloaded = selected.some((id) => !garmentItems.some((item) => item.id === id));
  // Thẻ gợi ý xin tải nốt tủ đồ (bộ đã lưu có món ở trang chưa tải).
  const [needAllGarments, setNeedAllGarments] = useState(false);
  const requestAllGarments = useCallback(() => setNeedAllGarments(true), []);
  useEffect(() => {
    if ((searchTerm || selectionUnloaded || needAllGarments) && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [searchTerm, selectionUnloaded, needAllGarments, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const upload = useMutation({
    mutationFn: async () => {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error(t('Cần quyền truy cập thư viện ảnh để chọn ảnh toàn thân.'));
      // Không bật khung cắt: trên iOS khung cắt của hệ thống luôn vuông (bỏ qua `aspect`),
      // nên ảnh toàn thân bị mất đầu/chân và mất một phần outfit. Gửi nguyên ảnh lên máy chủ.
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 });
      if (picked.canceled) return null;
      const asset = picked.assets[0];
      const form = new FormData();
      form.append('personImage', imageUploadFile(await shrinkForUpload(asset), 'person.jpg'));
      return apiRequest<PersonImage>('/api/person-image', { method: 'POST', body: form });
    },
    onSuccess: (item) => {
      if (!item) return;
      queryClient.setQueryData(['person-image'], { item });
      queryClient.setQueryData(['try-on-results'], { items: [] });
      setPrivacyConsent(false);
      void queryClient.invalidateQueries({ queryKey: ['try-on-results'] });
      void queryClient.invalidateQueries({ queryKey: ['person-image-history'] });
      setNotice({ tone: 'success', text: t('Ảnh toàn thân đã sẵn sàng.') });
      // Máy chủ kiểm tra ảnh sau khi nhận: có cảnh báo thì cập nhật vào ảnh đang hiện.
      void apiRequest<{ item: PersonImage | null }>('/api/person-image/check', { timeoutMs: 45_000 }).then(({ item: checked }) => {
        queryClient.setQueryData<{ item: PersonImage | null }>(['person-image'], (current) =>
          checked && current?.item?.imageUrl === checked.imageUrl ? { item: checked } : current);
      }).catch(() => undefined);
    },
  });
  const deletePerson = useMutation({
    mutationFn: () => apiRequest<{ deleted: boolean }>('/api/person-image', { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.setQueryData(['person-image'], { item: null });
      setPrivacyConsent(false);
      void queryClient.invalidateQueries({ queryKey: ['person-image-history'] });
      setNotice({ tone: 'success', text: t('Đã gỡ ảnh tải lên. Các outfit đã tạo vẫn được giữ nguyên.') });
    },
  });
  // Lịch sử ảnh toàn thân chỉ là tiện ích: lỗi tải thì ẩn đi, không chặn phòng thử.
  const personHistory = useQuery({ queryKey: ['person-image-history'], queryFn: () => apiRequest<PersonImageHistory>('/api/person-images') });
  const activatePerson = useMutation({
    mutationFn: async (item: PersonImageHistoryItem) => {
      const person = await apiRequest<PersonImage>(`/api/person-images/${item.id}/activate`, { method: 'POST' });
      // Server đã đưa kết quả thử đồ của ảnh này về ô hiện tại: lấy luôn bộ đồ của góc trước để chọn lại món.
      const [restored, outfits] = await Promise.all([
        apiRequest<{ items: TryOnResult[] }>('/api/generations/results').catch(() => null),
        apiRequest<{ items: SavedOutfit[] }>('/api/generations/outfits').catch(() => null),
      ]);
      const front = restored?.items.find((result) => result.angle === 'front');
      const outfit = front ? outfits?.items.find((entry) => entry.frontImageUrl === front.imageUrl) ?? null : null;
      return { person, restored, outfit };
    },
    onSuccess: ({ person: item, restored, outfit }, chosen) => {
      queryClient.setQueryData(['person-image'], { item });
      if (restored) queryClient.setQueryData(['try-on-results'], restored);
      else void queryClient.invalidateQueries({ queryKey: ['try-on-results'] });
      void queryClient.invalidateQueries({ queryKey: ['person-image-history'] });
      // Chọn lại đúng các món của bộ góc trước để tạo góc sau ngay, không phải chọn lại đồ.
      if (outfit) {
        setSelected(outfit.garmentIds);
        const kocPost = outfit.kocItems?.[0]?.postId ?? null;
        setKocTrayId(kocPost);
        setKocSelected(kocPost ? (outfit.kocItems ?? []).map((entry) => entry.position) : null);
        setCreditInspiration(outfit.inspiration?.credit ?? true);
      }
      setPrivacyConsent(false);
      haptic.success();
      setNotice({ tone: 'success', text: chosen.hasResults ? t('Đã dùng lại ảnh này, kèm kết quả thử đồ trước đó.') : t('Đã dùng lại ảnh này.') });
    },
  });
  // Mở lại màn (khởi động lại app): chọn lại các món đang chọn lần trước (nhớ trên máy theo tài khoản);
  // chưa nhớ gì mà góc trước hiện lại thì chọn các món của bộ đó. Chỉ khi người dùng chưa chọn món nào.
  const userId = session?.user.id ?? null;
  const [selectionReady, setSelectionReady] = useState(false);
  const selectionRestoredRef = useRef(false);
  const restoredFront = results.data?.items.find((result) => result.angle === 'front')?.imageUrl ?? null;
  useEffect(() => {
    if (selectionRestoredRef.current || !userId || !results.data || !garments.data) return;
    selectionRestoredRef.current = true;
    const untouched = () => selectedRef.current.length === 0 && !kocTrayIdRef.current && !sampleLookRef.current;
    const apply = (garmentIds: string[], koc: TryOnSelection['koc']) => {
      setSelected(garmentIds);
      if (koc?.positions.length) {
        setKocTrayId(koc.postId);
        setKocSelected(koc.positions);
        setCreditInspiration(koc.credit);
      }
    };
    void (async () => {
      try {
        const stored = await readTryOnSelection(userId);
        if (!untouched()) return;
        if (stored?.look) { setSampleLook(stored.look); return; }
        if (stored) { apply(stored.garmentIds, stored.koc); return; }
        if (!restoredFront) return;
        const outfits = await apiRequest<{ items: SavedOutfit[] }>('/api/generations/outfits');
        const outfit = outfits.items.find((entry) => entry.frontImageUrl === restoredFront);
        const kocPost = outfit?.kocItems?.[0]?.postId;
        if (outfit && untouched()) {
          apply(outfit.garmentIds, kocPost ? { postId: kocPost, positions: (outfit.kocItems ?? []).map((entry) => entry.position), credit: outfit.inspiration?.credit ?? true } : null);
        }
      } catch {
        // Không đọc được: để người dùng chọn lại.
      } finally {
        setSelectionReady(true);
      }
    })();
  }, [userId, results.data, garments.data, restoredFront]);
  // Nhớ lựa chọn mỗi khi đổi (sau khi đã chọn lại lần đầu, để không ghi đè bằng lựa chọn trống).
  useEffect(() => {
    if (!selectionReady || !userId) return;
    void writeTryOnSelection(userId, {
      garmentIds: selected,
      koc: kocTrayId && kocSelected?.length ? { postId: kocTrayId, positions: kocSelected, credit: creditInspiration } : null,
      look: sampleLook,
    });
  }, [selectionReady, userId, selected, kocTrayId, kocSelected, creditInspiration, sampleLook]);
  const deleteHistory = useMutation({
    mutationFn: (item: PersonImageHistoryItem) => apiRequest<PersonImageHistory>(`/api/person-images/${item.id}`, { method: 'DELETE' }),
    onSuccess: (history, removed) => {
      queryClient.setQueryData(['person-image-history'], history);
      if (removed.active) {
        queryClient.setQueryData(['person-image'], { item: null });
        setPrivacyConsent(false);
      }
      setNotice({ tone: 'success', text: t('Đã xoá ảnh khỏi lịch sử.') });
    },
  });
  // Lượt còn dở từ trước khi app bị tắt; khác null thì `generate` chờ tiếp lượt đó thay vì tạo mới.
  const [resumed, setResumed] = useState<PendingGeneration | null>(null);
  const resumeRef = useRef<PendingGeneration | null>(null);
  const generatingRef = useRef(false);
  const generate = useMutation({
    // Bảng việc "Bắt đầu với Fitsy" dựa vào khoá này để biết đang tạo ảnh.
    mutationKey: ['try-on-generate'],
    // Không tự gửi lại ở tầng react-query: mỗi lần thử lại phải dùng đúng Idempotency-Key của generateTryOn.
    retry: false,
    mutationFn: (angle: 'front' | 'back') => {
      const pending = resumeRef.current;
      resumeRef.current = null;
      if (pending) return resumeTryOn(pending);
      return generateTryOn(angle,
      {
        garmentIds: selectedGarmentIds,
        privacyConfirmed: privacyConsent,
        preservePose: angle === 'front' ? preservePoseFront : preservePoseBack,
        // Món tạm từ bài KOC: chỉ gửi khi có chọn, cùng một bài, theo thứ tự trong bài.
        ...(kocTrayId && kocCount > 0 ? {
          kocItems: kocSelectedItems.map((item) => ({ postId: kocTrayId, position: item.position })).sort((a, b) => a.position - b.position),
          creditInspiration,
        } : {}),
        ...(sampleLook ? { sampleLookId: sampleLook } : {}),
      },
      {
        // Khóa theo người dùng + ảnh gốc + ảnh góc trước: đổi một trong số đó thì là yêu cầu mới.
        userId: session?.user.id ?? '',
        personImage: person.data?.item?.imageUrl ?? '',
        frontReference: angle === 'back' ? results.data?.items.find((item) => item.angle === 'front')?.imageUrl ?? '' : '',
      }, (key, startedAt) => { if (userId) void writePendingGeneration(userId, { key, angle, startedAt }); });
    },
    onSettled: () => { if (userId) void clearPendingGeneration(userId); },
    onError: (error) => {
      // Gói đã đổi (vd. hạ gói) mà app còn giữ giới hạn cũ: tải lại gói để bộ đếm và bước chọn đồ đúng giới hạn mới.
      if (error instanceof ApiError && error.code === 'selection_limit') void queryClient.invalidateQueries({ queryKey: ['plans'] });
      // Admin vừa tắt "Thử đồ": tải lại cờ tính năng để nút tạo khoá và nói rõ lý do.
      if (error instanceof ApiError && error.code === 'feature_disabled') void queryClient.invalidateQueries({ queryKey: featureFlagsKey });
      // Lỗi mạng vẫn có thể là ảnh đã tạo xong trên server: làm mới danh sách và lượt còn lại.
      void queryClient.invalidateQueries({ queryKey: ['try-on-results'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      // Món KOC có thể vừa ngừng bán: tải lại bài để khay chỉ còn món thử được.
      if (kocTrayId && kocCount > 0) void queryClient.invalidateQueries({ queryKey: kocKeys.post(kocTrayId) });
    },
    onSuccess: (item) => {
      if (item.angle === 'front') {
        const previous = queryClient.getQueryData<{ items: TryOnResult[] }>(['try-on-results'])?.items.find((result) => result.angle === 'front')?.imageUrl
          ?? queryClient.getQueryData<{ item: PersonImage | null }>(['person-image'])?.item?.imageUrl;
        if (previous) setRevealFrom(previous);
      }
      haptic.success();
      queryClient.setQueryData<{ items: TryOnResult[] }>(['try-on-results'], (current) => ({
        items: item.angle === 'front'
          ? [item]
          : [item, ...(current?.items ?? []).filter((result) => result.angle === 'front')],
      }));
      void queryClient.invalidateQueries({ queryKey: ['saved-outfits'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
      if (item.outfitSaved === false) {
        // Ảnh đã tạo (và đã trừ lượt) nhưng mục Outfit đã đầy theo gói.
        setNotice({ tone: 'info', text: t('Mục Outfit đã đầy, không thể lưu thêm.') });
        return;
      }
      setNotice({ tone: 'success', text: item.angle === 'front' ? t('Đã tạo và lưu góc trước outfit.') : t('Đã bổ sung góc sau cho outfit.') });
    },
  });
  // Mở lại app giữa lúc đang tạo: đếm tiếp và nhận kết quả. Chờ tải xong kết quả cũ để nó không đè lên kết quả mới.
  const resumeCheckedRef = useRef(false);
  const resultsLoaded = Boolean(results.data);
  const { mutate: runGenerate } = generate;
  useEffect(() => {
    if (resumeCheckedRef.current || !userId || !resultsLoaded) return;
    resumeCheckedRef.current = true;
    void readPendingGeneration(userId).then((pending) => {
      if (!pending || generatingRef.current) return;
      resumeRef.current = pending;
      setResumed(pending);
      runGenerate(pending.angle);
    });
  }, [userId, resultsLoaded, runGenerate]);
  // Lắc máy để phối ngẫu nhiên từ tủ đồ (chỉ khi phòng thử đang hiện).
  const shakeMax = plans.data?.current.entitlements.selectedGarments ?? 8;
  useShake(active && focused && garmentItems.length >= 2 && !generate.isPending, () => void (async () => {
    // Đang có món từ bài KOC: giữ nguyên khay, chỉ phối thêm món trong tủ cho phần còn trống.
    if (kocCount > 0 && shakeMax - kocCount <= 0) {
      haptic.light();
      setNotice({ tone: 'info', text: t('Bộ đã đủ món từ bài KOC. Bỏ bớt một món KOC để lắc phối thêm.') });
      return;
    }
    const minPick = kocCount > 0 ? 1 : 2;
    // Id của một bộ, đã khử trùng và cắt theo giới hạn của gói (chừa chỗ cho món KOC).
    const idsOf = (outfit: RecommendedOutfit) => fitAroundKoc(Array.from(new Set([
      outfit.slots.tops?.id,
      outfit.slots.onepiece?.id,
      outfit.slots.bottoms?.id,
      outfit.slots.outerwear?.id,
      outfit.slots.shoes?.id,
      ...(outfit.slots.accessories ?? []).map((item) => item.id),
    ].filter((id): id is string => typeof id === 'string'))), shakeMax);
    const sameAsCurrent = (ids: string[]) =>
      ids.length === selectedGarmentIds.length && ids.every((id) => selectedGarmentIds.includes(id));

    // Dùng đúng tính chất và thời tiết đang hiện trên thẻ; máy chủ không trả được thì ghép trên máy.
    // Mỗi lần lắc chỉ xin một bộ (máy chủ chỉ ghi nhận bộ thật sự hiện ra), bỏ các bộ đã lắc ra trước đó.
    const selectionBefore = selectedRef.current;
    const shakeWeather = currentWeather ? toWeatherInput(currentWeather) : DEFAULT_WEATHER_INPUT;
    const shakeContext = `${occasion}|${shakeWeather.temperatureC}|${shakeWeather.condition}`;
    if (shakeShownRef.current.context !== shakeContext) shakeShownRef.current = { context: shakeContext, ids: [] };
    const shown = shakeShownRef.current;
    const pickFrom = (outfits: RecommendedOutfit[]) => {
      for (const outfit of outfits) {
        if (shown.ids.includes(outfit.id)) continue;
        const ids = idsOf(outfit);
        // Bộ trùng bộ đang chọn (vd. vừa "Thử ngay"): coi như đã xem, lần sau máy chủ bỏ qua.
        shown.ids.push(outfit.id);
        if (ids.length >= minPick && !sameAsCurrent(ids)) return ids;
      }
      return null;
    };
    // Admin tắt "Gợi ý outfit": không gọi API (máy chủ sẽ trả 503), ghép ngẫu nhiên trên máy như khi lỗi.
    const ask = () => features.recommendations
      ? fetchOutfitSuggestions(session?.user.id ?? null, occasion, currentWeather, { limit: 1, excludeOutfitIds: shown.ids }).catch((): RecommendedOutfit[] => [])
      : Promise.resolve<RecommendedOutfit[]>([]);
    // Máy chủ có thể cần vài giây (chấm tủ đồ): báo đang tìm, không để lần lắc im lặng.
    const searching = t('Đang tìm bộ phù hợp…');
    if (features.recommendations) setNotice({ tone: 'info', text: searching });
    let first = await ask();
    // Máy chủ đã quay lại từ đầu (trả bộ đã lắc ra): bắt đầu vòng mới.
    if (first.length === 1 && shown.ids.includes(first[0].id)) shown.ids.length = 0;
    let serverIds = pickFrom(first);
    // Bộ máy chủ đưa trùng bộ đang chọn: xin thêm một lần, bỏ bộ đó.
    if (!serverIds && first.length === 1 && selectedRef.current === selectionBefore) {
      first = await ask();
      serverIds = pickFrom(first);
    }
    // Người dùng đã tự chọn món khác trong lúc chờ: không ghi đè lựa chọn của họ.
    if (selectedRef.current !== selectionBefore) {
      setNotice((current) => (current?.text === searching ? null : current));
      return;
    }
    let pickedIds: string[] = serverIds ?? [];
    // Máy chủ không đưa được bộ nào khác (lỗi, tắt gợi ý, hoặc chỉ ra được bộ đang chọn):
    // ghép ngẫu nhiên từ tủ đồ theo thời tiết vài lần cho tới khi ra bộ khác bộ đang chọn.
    if (!serverIds) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const picked = pickOutfit(garmentItems, { random: Math.random, maxItems: shakeMax, weather: currentWeather });
        const ids = fitAroundKoc(Array.from(new Set(picked.ids)), shakeMax);
        if (ids.length >= minPick && !sameAsCurrent(ids)) {
          pickedIds = ids;
          break;
        }
      }
      if (pickedIds.length === 0) {
        haptic.light();
        setNotice({ tone: 'info', text: t('Tủ đồ chưa đủ món để phối bộ khác.') });
        return;
      }
    }
    haptic.medium();
    setSelected(pickedIds);
    setNotice({ tone: 'info', text: kocCount > 0
      ? t('Đã phối thêm ') + pickedIds.length + t(' món trong tủ, giữ món từ bài KOC.')
      : t('Đã phối ngẫu nhiên ') + pickedIds.length + t(' món đồ.') });
  })());
  const loading = person.data === undefined || garments.data === undefined || results.data === undefined || plans.data === undefined;
  const loadError = (person.data === undefined ? person.error : null) ?? (garments.data === undefined ? garments.error : null) ?? (results.data === undefined ? results.error : null) ?? (plans.data === undefined ? plans.error : null);
  if (loadError) return <ScreenError message={loadError instanceof Error ? loadError.message : t('Không thể mở phòng thử.')} onRetry={() => { void person.refetch(); void garments.refetch(); void results.refetch(); void plans.refetch(); }}/>;
  if (loading) return <ScreenLoading variant="cards" label={t('Đang chuẩn bị phòng thử…')}/>;

  const maxSelected = plans.data!.current.entitlements.selectedGarments;
  const latestFront = results.data!.items.find((item) => item.angle === 'front');
  const latestBack = results.data!.items.find((item) => item.angle === 'back');
  const mutationError = upload.error ?? deletePerson.error ?? activatePerson.error ?? deleteHistory.error ?? generate.error;
  const exhausted = mutationError instanceof ApiError && mutationError.status === 402;
  const mutationTitle = exhausted
    ? t('Bạn đã dùng hết lượt tạo ảnh.')
    : upload.error
      ? t('Chưa thể tải ảnh')
      : deletePerson.error
        ? t('Chưa thể gỡ ảnh')
        : activatePerson.error
          ? t('Chưa thể dùng lại ảnh')
          : deleteHistory.error
            ? t('Chưa thể xoá ảnh')
            // Nói rõ góc nào lỗi (giống web: lỗi góc trước không hiện như lỗi góc sau).
            : generate.variables === 'back' ? t('Chưa tạo được góc sau') : t('Chưa tạo được góc trước');
  const capNotice = () => {
    // Không im lặng bỏ qua lần chạm: nói rõ vì sao chưa chọn được.
    haptic.warning();
    setNotice({ tone: 'info', text: t('Tối đa ') + maxSelected + t(' món mỗi lần phối') + (kocCount > 0 ? t(', tính cả món từ bài KOC.') : '.') });
  };
  // Trả về true khi món vừa được thêm (để chạy hiệu ứng bay vào khung).
  const toggle = (id: string): boolean => {
    let available = selected.filter((itemId) => garmentItems.some((item) => item.id === itemId));
    if (available.includes(id)) {
      setNotice(null);
      haptic.select();
      setSelected(available.filter((item) => item !== id));
      return false;
    }
    // Đồ một mảnh chiếm cả ô áo trong lẫn ô quần: chọn bên này thì bỏ bên kia (kể cả món KOC).
    const category = categoryOfGarment(id);
    const conflicts = conflictsOf(category);
    const replaced = available.filter((itemId) => inConflicts(conflicts, categoryOfGarment(itemId)));
    const replacedKoc = kocSelectedItems.filter((item) => inConflicts(conflicts, item.category));
    available = available.filter((itemId) => !replaced.includes(itemId));
    if (available.length + kocCount - replacedKoc.length >= maxSelected) {
      capNotice();
      return false;
    }
    haptic.select();
    setNotice(replaced.length + replacedKoc.length > 0 ? { tone: 'info', text: conflictNotice(category) } : null);
    if (replacedKoc.length > 0) {
      setKocSelected(kocSelectedItems.filter((item) => !replacedKoc.includes(item)).map((item) => item.position));
    }
    setSelected([...available, id]);
    return true;
  };
  const toggleKoc = (item: KocTrayItem): boolean => {
    if (kocSelectedItems.includes(item)) {
      setNotice(null);
      haptic.select();
      setKocSelected(kocSelectedItems.filter((entry) => entry !== item).map((entry) => entry.position));
      return false;
    }
    const conflicts = conflictsOf(item.category);
    const replaced = selectedGarmentIds.filter((id) => inConflicts(conflicts, categoryOfGarment(id)));
    const keptKoc = kocSelectedItems.filter((entry) => !inConflicts(conflicts, entry.category));
    if (selectedGarmentIds.length - replaced.length + keptKoc.length >= maxSelected) {
      capNotice();
      return false;
    }
    haptic.select();
    setNotice(replaced.length + kocCount - keptKoc.length > 0 ? { tone: 'info', text: conflictNotice(item.category) } : null);
    if (replaced.length > 0) setSelected(selectedGarmentIds.filter((id) => !replaced.includes(id)));
    setKocSelected([...keptKoc.map((entry) => entry.position), item.position]);
    return true;
  };
  const dismissKocTray = () => {
    haptic.select();
    setNotice(null);
    setKocTrayId(null);
    setKocSelected(null);
  };
  // Bắt đầu thao tác mới thì bỏ lỗi cũ của thao tác khác, tránh lỗi "treo" mãi trên màn.
  const resetPersonHistory = () => { activatePerson.reset(); deleteHistory.reset(); };
  const startUpload = () => { setNotice(null); deletePerson.reset(); generate.reset(); resetPersonHistory(); upload.mutate(); };
  const startDelete = () => { setNotice(null); upload.reset(); generate.reset(); resetPersonHistory(); deletePerson.mutate(); };
  const startHistoryAction = (run: () => void) => { setNotice(null); upload.reset(); deletePerson.reset(); generate.reset(); resetPersonHistory(); run(); };
  const historyBusyId = activatePerson.isPending ? activatePerson.variables?.id ?? null
    : deleteHistory.isPending ? deleteHistory.variables?.id ?? null : null;
  const outfitLimit = plans.data?.current.entitlements.savedOutfits;
  const outfitsFull = !plans.data?.current.unlimited && outfitLimit !== undefined
    && savedOutfitCount.data !== undefined && savedOutfitCount.data >= outfitLimit;
  const startGenerate = (angle: 'front' | 'back') => {
    // Góc sau chỉ bổ sung cho outfit đã có nên không bị chặn; góc trước tạo outfit mới.
    if (angle === 'front' && outfitsFull) {
      haptic.warning();
      setNotice({ tone: 'info', text: t('Mục Outfit đã đầy ({0} bộ theo gói). Xoá bớt outfit cũ hoặc nâng gói để tạo thêm.', outfitLimit) });
      return;
    }
    setNotice(null); upload.reset(); deletePerson.reset(); resetPersonHistory(); setResumed(null); generatingRef.current = true; generate.mutate(angle);
  };

  const personItem = person.data!.item;
  const photoIssue = photoIssueMessage(personItem?.warnings);
  const selectedItems = selectedGarmentIds
    .map((id) => garmentItems.find((item) => item.id === id))
    .filter((item): item is Garment => Boolean(item));
  // Ô xem nhanh bộ đang phối: món trong tủ rồi tới món từ bài KOC.
  const previewEntries: { key: string; name: string; imageUrl: string; koc: boolean; onRemove: () => void }[] = [
    ...selectedItems.map((item) => ({
      key: item.id,
      name: item.name,
      imageUrl: item.frontProcessedUrl,
      koc: false,
      onRemove: () => { haptic.select(); setNotice(null); setSelected((current) => current.filter((id) => id !== item.id)); },
    })),
    ...kocSelectedItems.map((item) => ({
      key: 'koc-' + item.position,
      name: item.label || item.product.title,
      imageUrl: item.product.imageUrl,
      koc: true,
      onRemove: () => { toggleKoc(item); },
    })),
    ...(sampleLook ? [{
      key: 'sample-look',
      name: t('Bộ phối sẵn'),
      imageUrl: sampleLookImagePath(sampleLook),
      koc: false,
      onRemove: () => { haptic.select(); setNotice(null); setSampleLook(null); },
    }] : []),
  ];
  // Khung món đang phối luôn cao bằng 2 ô vuông, các ô tự chia nhỏ cho vừa: khung cao thấp theo số món
  // sẽ đẩy cả trang lên xuống mỗi lần chọn món ở cuối trang.
  const canAddMore = previewEntries.length > 0 && !sampleLook && totalSelected < maxSelected;
  const trayCells = previewEntries.length + (canAddMore ? 1 : 0);
  const gridSelected = trayCells > 2;
  const trayWidth = Math.floor((windowWidth - spacing.md * 2) * 0.36);
  const trayGap = gridSelected ? 6 : spacing.sm;
  const trayHeight = trayWidth * 2 + spacing.sm;
  const trayRows = Math.min(4, Math.ceil(trayCells / 2));
  const trayCellWidth = gridSelected ? Math.floor((trayWidth - trayGap) / 2) : trayWidth;
  const trayCellHeight = gridSelected ? Math.min(trayCellWidth * 1.6, (trayHeight - trayGap * (trayRows - 1)) / trayRows) : trayWidth;
  const preview = latestFront?.imageUrl ?? personItem?.imageUrl ?? null;
  const generatingFront = generate.isPending && generate.variables === 'front';
  // Admin tắt "Thử đồ" (trang admin → Tính năng): khoá nút tạo và nói rõ lý do, không gửi để chờ lỗi.
  const tryOnPaused = !features.try_on;
  const canGenerate = !generate.isPending && !tryOnPaused && Boolean(personItem) && totalSelected > 0 && privacyConsent && !outfitsFull;
  const generateHint = tryOnPaused
    ? t('Tính năng này đang tạm dừng. Vui lòng thử lại sau.')
    : outfitsFull
    ? t('Mục Outfit đã đầy ({0} bộ). Xoá bớt hoặc nâng gói để tạo thêm.', outfitLimit)
    : !personItem
    ? t('Thêm ảnh toàn thân để bắt đầu.')
    : !privacyConsent
        ? t('Tích ô đồng ý ở trên để tạo outfit.')
        : null;

  // Thứ tự theo bản vẽ Figma: ảnh + món đã chọn (có kết quả thì nút tạo góc sau), tùy chọn ảnh, ô đồng ý,
  // thẻ ảnh của bạn, gợi ý thời tiết, chọn đồ. Nút Tạo được ghim ở đáy màn, luôn thấy được.
  return <View ref={rootRef} collapsable={false} style={{ flex: 1, backgroundColor: colors.background }}>
  <ScrollView contentInsetAdjustmentBehavior="automatic" scrollEventThrottle={16} onScroll={onChromeScroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.lg }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View ref={trayRef} collapsable={false} style={{ width: trayWidth, minHeight: trayHeight, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', gap: trayGap }}>
        {previewEntries.length === 0
          ? <GuideTarget id={garmentItems.length > 0 ? 'try-choose' : undefined} press={() => onOpenWardrobe?.({ ids: [], reserved: 0 })} style={{ width: '100%' }}><Pressable accessibilityRole="button" accessibilityLabel={t('Chọn đồ để phối')} onPress={() => { haptic.select(); onOpenWardrobe?.({ ids: [], reserved: 0 }); }} style={({ pressed }) => ({ width: '100%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}>
              <AppIcon name="plus" size={22} color={brand.primary}/>
              <AppText variant="caption" style={{ textAlign: 'center' }}>{t('Chọn đồ để phối')}</AppText>
            </Pressable></GuideTarget>
          : previewEntries.map((item) => <Animated.View key={item.key} entering={ZoomIn.springify().damping(11).stiffness(190).delay(FLY_MS - 100)} exiting={ZoomOut.duration(160)} layout={LinearTransition.springify().damping(18).stiffness(180)} style={{ width: trayCellWidth, height: trayCellHeight, borderRadius: gridSelected ? radius.md : radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 2px 10px rgba(20, 26, 60, 0.06)' }}>
              <Image source={protectedImageSource(item.imageUrl, session?.access_token, 320)} accessibilityLabel={item.koc ? item.name + t(', từ bài KOC') : item.name} style={{ flex: 1, margin: gridSelected ? spacing.xs : spacing.sm }} contentFit="contain"/>
              <RemoveBadge name={item.name} onPress={item.onRemove} small={gridSelected}/>
              {item.koc && <View style={{ position: 'absolute', bottom: gridSelected ? 3 : 6, left: gridSelected ? 3 : 6, paddingHorizontal: gridSelected ? 4 : 6, paddingVertical: 1, borderRadius: radius.full, backgroundColor: colors.groupedBackground }}><AppText variant="caption" style={{ fontSize: gridSelected ? 9 : 11, fontWeight: '700', color: brand.primary }}>KOC</AppText></View>}
            </Animated.View>)}
        {canAddMore && <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Thêm món')}
          onPress={() => { haptic.select(); onOpenWardrobe?.({ ids: selectedGarmentIds, reserved: kocCount }); }}
          style={({ pressed }) => ({ width: trayCellWidth, height: trayCellHeight, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, borderRadius: gridSelected ? radius.md : radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}>
          <AppIcon name="plus" size={22} color={brand.primary}/>
          {!gridSelected && <AppText selectable={false} variant="caption">{t('Thêm món')}</AppText>}
        </Pressable>}
      </View>
      <AppIcon name="arrow" size={26} color={brand.primary}/>
      <View style={{ flex: 1 }}>
        {preview
          ? <OutfitAngles
              front={preview}
              back={latestFront ? latestBack?.imageUrl : null}
              onPressImage={(uri, angle) => latestFront
                // Đã có kết quả: mở màn xem outfit (so sánh trước/sau của góc trước, góc sau, nút chia sẻ).
                ? router.push({ pathname: '/compare', params: {
                    after: latestFront.imageUrl,
                    ...(personItem ? { before: personItem.imageUrl } : {}),
                    ...(latestBack ? { back: latestBack.imageUrl } : {}),
                    angle,
                  } })
                : router.push({ pathname: '/image-viewer', params: { uri, title: t('Ảnh toàn thân') } })}
              overlay={generate.isPending
                ? <DotMatrixRingLoader key={generate.submittedAt} startedAt={resumed?.startedAt ?? generate.submittedAt} accessibilityLabel={generate.variables === 'back' ? t('Đang tạo góc sau') : t('Đang tạo outfit')}/>
                : revealFrom ? <RevealOverlay key={revealFrom} from={revealFrom} onDone={clearReveal}/> : null}
            />
          : <GuideTarget id={totalSelected > 0 && !upload.isPending ? 'try-photo' : undefined} press={startUpload}><Pressable accessibilityRole="button" accessibilityLabel={t('Thêm ảnh toàn thân')} onPress={startUpload} disabled={upload.isPending} style={({ pressed }) => ({ width: '100%', aspectRatio: 3 / 5, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}>
              <AppIcon name="photo" size={32} color={brand.primary}/>
              <AppText variant="headline" style={{ textAlign: 'center' }}>{upload.isPending ? t('Đang tải ảnh…') : t('Thêm ảnh toàn thân')}</AppText>
              <AppText variant="caption" style={{ textAlign: 'center' }}>{t('Ảnh rõ người, đủ sáng')}</AppText>
            </Pressable></GuideTarget>}
      </View>
    </View>
    {/* Có góc trước: nút tạo góc sau ngay dưới ảnh. So sánh trước/sau và chia sẻ nằm trong màn xem ảnh (bấm vào ảnh).
        Góc trước vừa lỗi thì ẩn, không tạo góc sau dựa trên ảnh góc trước của bộ cũ. */}
    {latestFront && !(generate.isError && generate.variables === 'front') && <AppButton
      title={latestBack ? t('Tạo lại góc sau') : t('Tạo góc sau')}
      variant="secondary"
      loading={generate.isPending && generate.variables === 'back'}
      disabled={generate.isPending || tryOnPaused || totalSelected === 0 || !privacyConsent}
      onPress={() => startGenerate('back')}/>}
    {mutationError && <Notice tone="error" title={mutationTitle} text={exhausted ? t('Hãy đăng ký thêm để tiếp tục tạo ảnh.') : mutationError instanceof Error ? mutationError.message : t('Dịch vụ chưa được hỗ trợ, vui lòng thử ảnh khác.')}/>}
    {exhausted && <AppButton title={t('Xem các gói đăng ký')} variant="secondary" onPress={() => router.push('/plans')}/>}
    {/* Tùy chọn ảnh, giống web: giữ dáng riêng cho góc trước/sau. */}
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ fontWeight: '700', letterSpacing: 0.6, color: colors.secondaryLabel }}>{t('TÙY CHỌN ẢNH')}</AppText>
      <View style={{ borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row' }}>
          <OptionToggle label={t('Giữ dáng trước')} checked={preservePoseFront} onToggle={() => setPreservePoseFront((value) => !value)} style={{ flex: 1 }}/>
          <View style={{ width: 1, marginVertical: spacing.sm, backgroundColor: colors.separator }}/>
          <OptionToggle label={t('Giữ dáng sau')} checked={preservePoseBack} onToggle={() => setPreservePoseBack((value) => !value)} style={{ flex: 1 }}/>
        </View>
      </View>
    </View>
    {/* Ô đồng ý dùng ảnh: ngay dưới tùy chọn ảnh, tách khỏi thẻ "Ảnh của bạn". */}
    {personItem && <GuideTarget id={totalSelected > 0 && !privacyConsent ? 'try-consent' : undefined}><Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: privacyConsent }}
      accessibilityLabel={t('Đồng ý dùng ảnh để tạo outfit AI')}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => { haptic.select(); setPrivacyConsent((value) => !value); }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md }}>
      <Animated.View key={privacyConsent ? 'on' : 'off'} entering={privacyConsent ? ZoomIn.duration(180) : FadeIn.duration(120)}>
        <AppIcon name={privacyConsent ? 'checkboxOn' : 'checkboxOff'} size={22} color={privacyConsent ? brand.primary : colors.secondaryLabel}/>
      </Animated.View>
      <AppText variant="caption" style={{ flex: 1, color: colors.label }}>{t('Đồng ý dùng ảnh để tạo outfit AI')}</AppText>
    </Pressable></GuideTarget>}
    {/* Luôn có chỗ đổi/tải ảnh toàn thân, kể cả khi ô bên trên đang hiện ảnh kết quả cũ. */}
    <View style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {personItem
          ? <PreviewableImage uri={personItem.imageUrl} title={t('Ảnh toàn thân')} thumbnailWidth={320} style={{ width: 56, height: 72, borderRadius: radius.md, backgroundColor: colors.groupedBackground }} contentFit="cover"/>
          : <View style={{ width: 56, height: 72, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}><AppIcon name="photo" size={24} color={brand.primary}/></View>}
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="headline">{t('Ảnh của bạn')}</AppText>
          <AppText variant="caption">{personItem ? t('Dùng cho mọi lần thử đồ.') : t('Chọn ảnh toàn thân, rõ người và đủ sáng.')}</AppText>
        </View>
      </View>
      {photoIssue && <Notice tone="info" text={t(photoIssue)}/>}
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <AppButton title={personItem ? t('Đổi ảnh') : t('Chọn ảnh toàn thân')} variant="secondary" loading={upload.isPending} onPress={startUpload} style={{ flex: 1 }}/>
        {personItem && <AppButton title={t('Gỡ ảnh')} variant="destructive" loading={deletePerson.isPending} disabled={upload.isPending} onPress={() => showDialog(
          t('Gỡ ảnh đã tải lên?'),
          t('Chỉ ảnh toàn thân sẽ bị gỡ.'),
          [
            { text: t('Huỷ'), style: 'cancel' },
            { text: t('Gỡ ảnh'), style: 'destructive', onPress: startDelete },
          ],
        )} style={{ flex: 1 }}/>}
      </View>
      {livePreviewOn && livePreview.data && <AppButton
        title={t('Thử trực tiếp {0} giây bằng camera', livePreview.data.sessionSeconds)}
        icon="camera"
        variant="secondary"
        onPress={() => router.push({ pathname: '/live-preview', params: selectedGarmentIds[0] ? { garmentId: selectedGarmentIds[0] } : {} })}/>}
      {personHistory.data && <PersonImageHistoryStrip
        items={personHistory.data.items}
        max={personHistory.data.max}
        busyId={historyBusyId}
        disabled={Boolean(historyBusyId) || upload.isPending || deletePerson.isPending || generate.isPending}
        onSelect={(item) => startHistoryAction(() => activatePerson.mutate(item))}
        onDelete={(item) => startHistoryAction(() => deleteHistory.mutate(item))}/>}
    </View>
    {features.recommendations && <WeatherCard
      garments={garmentItems}
      garmentsComplete={!hasNextPage}
      onNeedGarments={requestAllGarments}
      maxItems={maxSelected}
      occasion={occasion}
      onOccasionChange={setOccasion}
      onWeatherChange={setCurrentWeather}
      onOpenWardrobe={onOpenWardrobe ? () => onOpenWardrobe() : undefined}
      onApply={(ids) => {
        // Có món từ bài KOC: giữ khay, chỉ thay phần món trong tủ cho vừa bộ.
        const fitted = fitAroundKoc(ids, maxSelected);
        if (kocCount > 0 && fitted.length === 0) {
          setNotice({ tone: 'info', text: t('Bộ đã đủ món từ bài KOC. Bỏ bớt một món KOC để dùng bộ gợi ý.') });
          return;
        }
        setSelected(fitted);
        setNotice({ tone: 'success', text: kocCount > 0 ? t('Đã chọn bộ gợi ý thời tiết, giữ món từ bài KOC.') : t('Đã chọn bộ gợi ý thời tiết.') });
      }}/>}
    {kocTrayId && <KocTray
      kocName={kocTrayPost?.owner.name ?? null}
      loading={kocPost.isPending}
      error={kocPost.error ? (kocPost.error instanceof Error ? kocPost.error.message : t('Chưa tải được bài KOC.')) : null}
      items={kocTrayItems}
      unavailableCount={kocUnavailableCount}
      selected={kocSelectedItems}
      credit={creditInspiration}
      accessToken={session?.access_token}
      onToggle={(item, node, source) => { if (toggleKoc(item)) void fly(node, source); }}
      onCredit={() => setCreditInspiration((value) => !value)}
      onDismiss={dismissKocTray}
      onRetry={() => void kocPost.refetch()}
      onOpenPost={() => router.push(kocPostHref(kocTrayId))}/>}
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <AppText variant="headline">{t('Chọn món đồ')}</AppText>
          {garmentItems.length >= 2 && <AppText variant="caption">{t('Lắc máy để phối ngẫu nhiên')}</AppText>}
        </View>
        <Animated.View ref={counterRef} style={counterStyle}>
          <AppText variant="caption" accessibilityLabel={t('Đã chọn ') + totalSelected + t(' trên ') + maxSelected + t(' món')} style={{ fontVariant: ['tabular-nums'], ...(totalSelected > maxSelected ? { color: colors.destructive, fontWeight: '700' } : null) }}>{totalSelected}/{maxSelected}</AppText>
        </Animated.View>
        {garmentItems.length > 0 && <Pressable
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? t('Đóng tìm kiếm') : t('Tìm món đồ')}
          hitSlop={8}
          onPress={() => { if (searchOpen) setSearch(''); setSearchOpen((value) => !value); }}
          style={{ minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: searchOpen ? colors.groupedBackground : colors.surface }}>
          <AppIcon name={searchOpen ? 'close' : 'search'} size={20} color={brand.primary}/>
        </Pressable>}
      </View>
      {searchOpen && <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46, paddingHorizontal: spacing.md, borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface }}>
        <AppIcon name="search" size={18} color={colors.secondaryLabel}/>
        <TextInput
          autoFocus
          value={search}
          onChangeText={setSearch}
          placeholder={t('Tìm theo tên hoặc loại đồ')}
          placeholderTextColor={colors.secondaryLabel}
          returnKeyType="search"
          style={{ flex: 1, minHeight: 44, color: colors.label, fontSize: 16 }}
        />
        {search.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel={t('Xoá từ khoá')} hitSlop={8} onPress={() => setSearch('')}><AppIcon name="close" size={18} color={colors.secondaryLabel}/></Pressable>}
      </Animated.View>}
      {presentCategories.length > 1 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs, paddingVertical: 2 }}>
        {(['all', ...presentCategories] as const).map((category) => {
          const activeChip = categoryFilter === category;
          return <Pressable
            key={category}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeChip }}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => { if (!activeChip) { haptic.select(); setCategoryFilter(category); } }}
            style={{ minHeight: 36, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: activeChip ? brand.primary : colors.surface, borderWidth: activeChip ? 0 : 1, borderColor: colors.separator }}>
            <AppText variant="caption" numberOfLines={1} style={{ fontWeight: activeChip ? '700' : '500', color: activeChip ? colors.onBrand : colors.label }}>
              {category === 'all' ? t('Tất cả') : categoryNames[category]}
            </AppText>
          </Pressable>;
        })}
      </ScrollView>}
      {garmentItems.length === 0
        ? <View style={{ paddingVertical: spacing.xl, alignItems: 'center', gap: spacing.sm, borderRadius: radius.xl, backgroundColor: colors.surface }}>
            <AppText variant="headline">{t('Tủ đồ đang trống')}</AppText>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Thêm món đầu tiên trong mục Tủ đồ.')}</AppText>
            {onOpenWardrobe && <AppButton title={t('Mở Tủ đồ')} variant="secondary" onPress={() => onOpenWardrobe()}/>}
          </View>
        : visibleGarments.length === 0 && (!searchTerm || !hasNextPage)
          ? <AppText variant="subhead" style={{ paddingVertical: spacing.lg, textAlign: 'center' }}>{searchTerm ? t('Không tìm thấy món nào khớp “') + search.trim() + '”.' : t('Chưa có món nào thuộc loại này.')}</AppText>
          : <FlatList
            horizontal
            data={visibleGarments}
            keyExtractor={(item) => item.id}
            extraData={selected}
            keyboardShouldPersistTaps="handled"
            showsHorizontalScrollIndicator={false}
            initialNumToRender={6}
            windowSize={5}
            getItemLayout={(_, index) => ({ length: GARMENT_CARD_WIDTH, offset: (GARMENT_CARD_WIDTH + spacing.sm) * index, index })}
            contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}
            renderItem={({ item }) => {
              const active = selected.includes(item.id);
              const source = protectedImageSource(item.frontProcessedUrl, session?.access_token, 320);
              return <GarmentPickCard name={item.name} source={source} active={active} onPress={(node) => { if (toggle(item.id)) void fly(node, source); }}/>;
            }}
            ListFooterComponent={!searchTerm && garments.hasNextPage ? <Pressable accessibilityRole="button" onPress={() => void garments.fetchNextPage()} disabled={garments.isFetchingNextPage} style={{ width: GARMENT_CARD_WIDTH, height: '100%', alignItems: 'center', justifyContent: 'center', padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface }}><AppText variant="headline" style={{ textAlign: 'center', color: brand.primary }}>{garments.isFetchingNextPage ? t('Đang tải…') : t('Tải thêm')}</AppText></Pressable> : undefined}
          />}
    </View>
  </ScrollView>
  <View style={{ gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.md, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.separator }}>
      {generateHint && <AppText variant="caption" style={{ textAlign: 'center' }}>{generateHint}</AppText>}
      <GuideTarget id={canGenerate ? 'try-generate' : undefined} press={() => startGenerate('front')}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={t('Tạo outfit ngay')}
        accessibilityState={{ disabled: !canGenerate, busy: generatingFront }}
        disabled={!canGenerate}
        onPress={() => startGenerate('front')}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 54, borderRadius: radius.full, borderCurve: 'continuous', backgroundColor: brand.primary, opacity: !canGenerate && !generatingFront ? 0.45 : 1, boxShadow: canGenerate ? '0 8px 20px rgba(20, 26, 60, 0.22)' : undefined }}>
        {generatingFront
          ? <><ActivityIndicator color={colors.onBrand}/><AppText variant="headline" style={{ color: colors.onBrand }}>{t('Đang tạo outfit…')}</AppText></>
          : <AppText variant="headline" style={{ color: colors.onBrand, fontSize: 19 }}>{t('Tạo outfit ngay')}</AppText>}
      </PressableScale>
      </GuideTarget>
      {outfitsFull && <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.lg }}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.navigate('/(tabs)/favorites')}>
          <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Mở mục Outfit')}</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/plans')}>
          <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Xem các gói')}</AppText>
        </Pressable>
      </View>}
  </View>
  {/* Nổi trên trang thay vì chèn vào giữa: không đẩy nội dung, và đang ở cuối trang vẫn đọc được. */}
  {notice && <View pointerEvents="none" style={{ position: 'absolute', top: spacing.sm, left: spacing.md, right: spacing.md }}>
    <Notice key={notice.text} tone={notice.tone} text={notice.text} onDismiss={() => setNotice(null)} autoHideMs={notice.tone === 'success' ? 4000 : 7000} style={{ boxShadow: '0 8px 24px rgba(20, 26, 60, 0.18)' }}/>
  </View>}
  {flyLayer}
  </View>;
}



/**
 * Khay "Từ bài KOC": món của bài KOC vừa bấm "Phối lại". Món tạm, chọn riêng với tủ đồ,
 * không lưu vào tủ; vẫn tính vào giới hạn món mỗi lần phối và tốn 1 lượt như thường.
 */
function KocTray({ kocName, loading, error, items, unavailableCount, selected, credit, accessToken, onToggle, onCredit, onDismiss, onRetry, onOpenPost }: {
  kocName: string | null;
  loading: boolean;
  error: string | null;
  items: KocTrayItem[];
  unavailableCount: number;
  selected: KocTrayItem[];
  credit: boolean;
  accessToken?: string;
  onToggle: (item: KocTrayItem, node: HostInstance | null, source: ImageProps['source']) => void;
  onCredit: () => void;
  onDismiss: () => void;
  onRetry: () => void;
  onOpenPost: () => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Animated.View entering={FadeIn.duration(200)} style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <AppIcon name="sparkles" size={20} color={brand.primary}/>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="headline">{t('Từ bài KOC')}</AppText>
        <AppText variant="caption" numberOfLines={2}>{kocName ? t('Bài của ') + kocName + '. ' : ''}{t('Chỉ để thử, không lưu vào tủ đồ.')}</AppText>
      </View>
      {!error && !loading && <Pressable accessibilityRole="link" accessibilityLabel={t('Xem bài KOC')} hitSlop={8} onPress={onOpenPost} style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs }}>
        <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>{t('Xem bài')}</AppText>
      </Pressable>}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Bỏ các món từ bài KOC')}
        hitSlop={8}
        onPress={onDismiss}
        style={({ pressed }) => ({ minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground, opacity: pressed ? 0.7 : 1 })}>
        <AppIcon name="close" size={18} color={colors.secondaryLabel}/>
      </Pressable>
    </View>
    {loading
      ? <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 }}>
          <ActivityIndicator color={brand.primary}/>
          <AppText variant="caption">{t('Đang tải bài KOC…')}</AppText>
        </View>
      : error
        ? <View style={{ gap: spacing.sm }}>
            <AppText variant="subhead">{error}</AppText>
            <AppButton title={t('Thử lại')} variant="secondary" onPress={onRetry}/>
          </View>
        : items.length === 0
          ? <AppText variant="subhead">{t('Các món trong bài này hiện không còn bán nên chưa thử được.')}</AppText>
          : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
              {items.map((item) => {
                const active = selected.includes(item);
                const similar = item.matchLevel === 'similar';
                const source = protectedImageSource(item.product.imageUrl, accessToken, 320);
                return <GarmentPickCard
                  key={item.position}
                  name={item.label || item.product.title}
                  accessibilityLabel={(item.label || item.product.title) + (similar ? t(', món tương tự') : '')}
                  note={similar ? t('Món tương tự') : undefined}
                  source={source}
                  active={active}
                  cover
                  onPress={(node) => onToggle(item, node, source)}/>;
              })}
            </ScrollView>}
    {unavailableCount > 0 && items.length > 0 && <AppText variant="caption">{unavailableCount}{' '}{t('món không còn bán nên chưa thử được.')}</AppText>}
    {items.length > 0 && <OptionToggle
      label={t('Ghi nguồn cảm hứng')}
      detail={credit ? t('Hiện tên KOC khi bạn chia sẻ hoặc xin ý kiến bộ này.') : t('Không hiện tên KOC khi chia sẻ.')}
      checked={credit}
      onToggle={onCredit}
      style={{ paddingHorizontal: 0 }}/>}
  </Animated.View>;
}

/** Một dòng tùy chọn có ô tích, vùng chạm cao tối thiểu 44pt. */
function OptionToggle({ label, detail, checked, onToggle, style }: { label: string; detail?: string; checked: boolean; onToggle: () => void; style?: ViewStyle }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Pressable
    accessibilityRole="checkbox"
    accessibilityState={{ checked }}
    accessibilityLabel={label}
    onPress={() => { haptic.select(); onToggle(); }}
    style={({ pressed }) => [{ flexDirection: 'row', alignItems: detail ? 'flex-start' : 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, opacity: pressed ? 0.7 : 1 }, style]}>
    <Animated.View key={checked ? 'on' : 'off'} entering={checked ? ZoomIn.duration(180) : FadeIn.duration(120)}>
      <AppIcon name={checked ? 'checkboxOn' : 'checkboxOff'} size={22} color={checked ? brand.primary : colors.secondaryLabel}/>
    </Animated.View>
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="caption" numberOfLines={1} style={{ fontWeight: '700', color: colors.label }}>{label}</AppText>
      {detail && <AppText variant="caption">{detail}</AppText>}
    </View>
  </Pressable>;
}

/** Nút X ở góc ô món đã chọn: bỏ món khỏi bộ đang phối. Vùng chạm mở rộng tới 44pt. */
function RemoveBadge({ name, onPress, small = false }: { name: string; onPress: () => void; small?: boolean }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={t('Bỏ ') + name + t(' khỏi bộ đang phối')}
    hitSlop={small ? 12 : 10}
    onPress={onPress}
    style={({ pressed }) => ({ position: 'absolute', top: small ? 3 : 6, right: small ? 3 : 6, width: small ? 20 : 26, height: small ? 20 : 26, borderRadius: small ? 10 : 13, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: small ? 1.5 : 2, borderColor: colors.surface, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
    <AppIcon name="close" size={small ? 10 : 13} color={colors.onBrand}/>
  </Pressable>;
}

/** Thẻ món trong danh sách chọn. `onPress` nhận khung ảnh để hiệu ứng bay biết xuất phát từ đâu. */
function GarmentPickCard({ name, accessibilityLabel = name, note, source, active, cover = false, onPress }: {
  name: string;
  accessibilityLabel?: string;
  note?: string;
  source: ImageProps['source'];
  active: boolean;
  /** Ảnh sản phẩm trong bài KOC lấp kín khung; món trong tủ thì hiện trọn. */
  cover?: boolean;
  onPress: (node: HostInstance | null) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const imageRef = useRef<HostInstance>(null);
  return <PressableScale
    accessibilityRole="checkbox"
    accessibilityLabel={accessibilityLabel}
    accessibilityState={{ checked: active }}
    onPress={() => onPress(imageRef.current)}
    scaleTo={0.94}
    style={{ width: GARMENT_CARD_WIDTH, gap: spacing.xs, padding: spacing.xs, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 2, borderColor: active ? brand.primary : 'transparent', backgroundColor: cover ? colors.groupedBackground : colors.surface }}>
    <View ref={imageRef} collapsable={false}>
      <Image source={source} style={{ width: '100%', height: 112, borderRadius: radius.md, backgroundColor: cover ? colors.surface : colors.groupedBackground }} contentFit={cover ? 'cover' : 'contain'} transition={180}/>
    </View>
    <AppText variant="caption" numberOfLines={1} style={{ paddingHorizontal: 2, color: active ? brand.primary : cover ? colors.label : colors.secondaryLabel, fontWeight: active ? '700' : '500' }}>{name}</AppText>
    {note && <AppText variant="caption" numberOfLines={1} style={{ paddingHorizontal: 2, fontSize: 11, color: colors.secondaryLabel }}>{note}</AppText>}
    {active && <CheckBadge animated/>}
  </PressableScale>;
}

function CheckBadge({ animated = false }: { animated?: boolean }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Animated.View
    entering={animated ? ZoomIn.duration(180) : undefined}
    exiting={animated ? ZoomOut.duration(120) : undefined}
    style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: 2, borderColor: colors.surface }}>
    <AppIcon name="check" size={13} color={colors.onBrand}/>
  </Animated.View>;
}
