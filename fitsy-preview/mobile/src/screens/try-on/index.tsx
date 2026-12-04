import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { ActivityIndicator, Alert, Pressable, ScrollView, TextInput, View, type ViewStyle } from 'react-native';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import Animated, { Easing, FadeIn, FadeOut, ZoomIn, ZoomOut, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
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
import { getDefaultOccasion, recommendOutfits, type Occasion, type RecommendedOutfit } from '@/services/recommendation';
import type { WeatherNow } from '@/services/weather';
import { router, useFocusEffect } from 'expo-router';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { ApiError, apiRequest, protectedImageSource } from '@/services/api-client';
import { generateTryOn } from '@/services/generation-api';
import { imageUploadFile } from '@/services/image-upload';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import { categoryNames } from '@/screens/wardrobe';
import { PersonImageHistoryStrip } from '@/components/person-image-history';
import type { Garment, LivePreviewStatus, PageResponse, PersonImage, PersonImageHistory, PersonImageHistoryItem, PlanSnapshot, SavedOutfit, TryOnResult } from '@/types/api';

const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase().trim();

type TryOnNotice = { tone: 'success' | 'info'; text: string };
/** Thời gian ước tính một lần tạo ảnh, dùng cho thanh tiến độ (chỉ để báo hiệu, không phải tiến độ thật). */
const EXPECTED_GENERATION_MS = 45_000;
const GARMENT_PAGE_SIZE = 40;

/** Mẹo hiện luân phiên trong lúc chờ tạo ảnh. */
const WAITING_TIPS = [
  'Áo sáng màu + quần tối màu luôn là công thức an toàn.',
  'Sơ vin nhẹ phía trước giúp chân trông dài hơn.',
  'Một món phụ kiện nổi bật là đủ, đừng để tất cả cùng "nói".',
  'Đồ oversize hợp nhất khi phần còn lại gọn gàng.',
  'Giày cùng tông với quần giúp dáng liền mạch.',
  'Ảnh rõ người, đủ sáng thì AI phối càng chuẩn.',
];

export function TryOnScreen({ onOpenWardrobe, active = true }: { onOpenWardrobe?: () => void; active?: boolean } = {}) {
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  const [notice, setNotice] = useState<TryOnNotice | null>(null);
  // Nâng state dịp và thời tiết để lắc máy dùng đúng dữ liệu hiển thị trên thẻ
  const [occasion, setOccasion] = useState<Occasion>(getDefaultOccasion);
  const [currentWeather, setCurrentWeather] = useState<WeatherNow | null>(null);
  const lastShakeIndexRef = useRef<number>(-1);
  // Cuộn xuống thu header và thanh tab, cuộn lên thì hiện lại.
  const onChromeScroll = useChromeScroll();
  // Danh sách bộ ở lần lắc trước: danh sách đổi (dịp, thời tiết, tủ đồ) thì quay vòng lại từ bộ tốt nhất.
  const lastShakeListRef = useRef('');
  // Phải tích lại mỗi khi đổi ảnh toàn thân, giống bản web.
  const [privacyConsent, setPrivacyConsent] = useState(false);
  // Tắt: nền studio xám trơn. Bật: giữ nguyên bối cảnh trong ảnh gốc.
  const [keepBackground, setKeepBackground] = useState(false);
  // Giữ dáng của ảnh gốc, chỉnh riêng cho góc trước và góc sau (giống web).
  const [preservePoseFront, setPreservePoseFront] = useState(true);
  const [preservePoseBack, setPreservePoseBack] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  // Lọc lưới chọn đồ theo loại; 'all' là tất cả.
  const [categoryFilter, setCategoryFilter] = useState<Garment['category'] | 'all'>('all');
  // Ảnh trước khi có kết quả mới: phủ lên rồi bị "quét" đi để lộ outfit mới.
  const [revealFrom, setRevealFrom] = useState<string | null>(null);
  const clearReveal = useCallback(() => setRevealFrom(null), []);
  const [focused, setFocused] = useState(true);
  useFocusEffect(useCallback(() => { setFocused(true); return () => setFocused(false); }, []));
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const person = useQuery({ queryKey: ['person-image'], queryFn: () => apiRequest<{ item: PersonImage | null }>('/api/person-image') });
  const garments = useInfiniteQuery({
    queryKey: ['garments', 'catalog'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<Garment>>(`/api/garments?limit=${GARMENT_PAGE_SIZE}&offset=${pageParam}`),
    getNextPageParam: (lastPage) => lastPage.nextOffset ?? undefined,
  });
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
  const garmentItems = useMemo(() => garments.data?.pages.flatMap((page) => page.items) ?? [], [garments.data?.pages]);
  const selectedGarmentIds = selected.filter((id) => garmentItems.some((item) => item.id === id));
  const searchTerm = normalize(deferredSearch);
  const visibleGarments = useMemo(() => garmentItems.filter((item) =>
    (categoryFilter === 'all' || item.category === categoryFilter)
    && (!searchTerm || normalize(item.name + ' ' + categoryNames[item.category]).includes(searchTerm))),
  [garmentItems, searchTerm, categoryFilter]);
  // Chỉ hiện các loại đang có trong tủ, theo thứ tự mặc từ trên xuống.
  const presentCategories = useMemo(() => (['tops', 'outerwear', 'onepiece', 'bottoms', 'shoes', 'accessories'] as const)
    .filter((category) => garmentItems.some((item) => item.category === category)), [garmentItems]);
  // Đang tìm thì tải nốt các trang còn lại để không bỏ sót món ở cuối tủ.
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = garments;
  useEffect(() => {
    if (searchTerm && hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [searchTerm, hasNextPage, isFetchingNextPage, fetchNextPage]);
  const upload = useMutation({
    mutationFn: async () => {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error('Cần quyền truy cập thư viện ảnh để chọn ảnh toàn thân.');
      // Không bật khung cắt: trên iOS khung cắt của hệ thống luôn vuông (bỏ qua `aspect`),
      // nên ảnh toàn thân bị mất đầu/chân và mất một phần outfit. Gửi nguyên ảnh lên máy chủ.
      const picked = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: false, quality: 0.9 });
      if (picked.canceled) return null;
      const asset = picked.assets[0];
      const form = new FormData();
      form.append('personImage', imageUploadFile(asset, 'person.jpg'));
      return apiRequest<PersonImage>('/api/person-image', { method: 'POST', body: form });
    },
    onSuccess: (item) => {
      if (!item) return;
      queryClient.setQueryData(['person-image'], { item });
      queryClient.setQueryData(['try-on-results'], { items: [] });
      setPrivacyConsent(false);
      void queryClient.invalidateQueries({ queryKey: ['try-on-results'] });
      void queryClient.invalidateQueries({ queryKey: ['person-image-history'] });
      setNotice({ tone: 'success', text: 'Ảnh toàn thân đã sẵn sàng.' });
    },
  });
  const deletePerson = useMutation({
    mutationFn: () => apiRequest<{ deleted: boolean }>('/api/person-image', { method: 'DELETE' }),
    onSuccess: () => {
      queryClient.setQueryData(['person-image'], { item: null });
      setPrivacyConsent(false);
      void queryClient.invalidateQueries({ queryKey: ['person-image-history'] });
      setNotice({ tone: 'success', text: 'Đã gỡ ảnh tải lên. Các outfit đã tạo vẫn được giữ nguyên.' });
    },
  });
  // Lịch sử ảnh toàn thân chỉ là tiện ích: lỗi tải thì ẩn đi, không chặn phòng thử.
  const personHistory = useQuery({ queryKey: ['person-image-history'], queryFn: () => apiRequest<PersonImageHistory>('/api/person-images') });
  const activatePerson = useMutation({
    mutationFn: (item: PersonImageHistoryItem) => apiRequest<PersonImage>(`/api/person-images/${item.id}/activate`, { method: 'POST' }),
    onSuccess: (item, chosen) => {
      queryClient.setQueryData(['person-image'], { item });
      // Server đã đưa kết quả thử đồ của ảnh này về ô hiện tại.
      void queryClient.invalidateQueries({ queryKey: ['try-on-results'] });
      void queryClient.invalidateQueries({ queryKey: ['person-image-history'] });
      setPrivacyConsent(false);
      haptic.success();
      setNotice({ tone: 'success', text: chosen.hasResults ? 'Đã dùng lại ảnh này, kèm kết quả thử đồ trước đó.' : 'Đã dùng lại ảnh này.' });
    },
  });
  const deleteHistory = useMutation({
    mutationFn: (item: PersonImageHistoryItem) => apiRequest<PersonImageHistory>(`/api/person-images/${item.id}`, { method: 'DELETE' }),
    onSuccess: (history, removed) => {
      queryClient.setQueryData(['person-image-history'], history);
      if (removed.active) {
        queryClient.setQueryData(['person-image'], { item: null });
        setPrivacyConsent(false);
      }
      setNotice({ tone: 'success', text: 'Đã xoá ảnh khỏi lịch sử.' });
    },
  });
  const generate = useMutation({
    // Không tự gửi lại ở tầng react-query: mỗi lần thử lại phải dùng đúng Idempotency-Key của generateTryOn.
    retry: false,
    mutationFn: (angle: 'front' | 'back') => generateTryOn(angle,
      { garmentIds: selectedGarmentIds, privacyConfirmed: privacyConsent, preservePose: angle === 'front' ? preservePoseFront : preservePoseBack, keepBackground },
      {
        // Khóa theo người dùng + ảnh gốc + ảnh góc trước: đổi một trong số đó thì là yêu cầu mới.
        userId: session?.user.id ?? '',
        personImage: person.data?.item?.imageUrl ?? '',
        frontReference: angle === 'back' ? results.data?.items.find((item) => item.angle === 'front')?.imageUrl ?? '' : '',
      }),
    onError: () => {
      // Lỗi mạng vẫn có thể là ảnh đã tạo xong trên server: làm mới danh sách và lượt còn lại.
      void queryClient.invalidateQueries({ queryKey: ['try-on-results'] });
      void queryClient.invalidateQueries({ queryKey: ['credits'] });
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
        setNotice({ tone: 'info', text: 'Mục Outfit đã đầy, không thể lưu thêm.' });
        return;
      }
      setNotice({ tone: 'success', text: item.angle === 'front' ? 'Đã tạo và lưu góc trước outfit.' : 'Đã bổ sung góc sau cho outfit.' });
    },
  });
  // Lắc máy để phối ngẫu nhiên từ tủ đồ (chỉ khi phòng thử đang hiện).
  const shakeMax = plans.data?.current.entitlements.selectedGarments ?? 8;
  useShake(active && focused && garmentItems.length >= 2 && !generate.isPending, () => {
    // Id của một bộ, đã khử trùng và cắt theo giới hạn của gói.
    const idsOf = (outfit: RecommendedOutfit) => Array.from(new Set([
      outfit.slots.tops?.id,
      outfit.slots.onepiece?.id,
      outfit.slots.bottoms?.id,
      outfit.slots.outerwear?.id,
      outfit.slots.shoes?.id,
      ...(outfit.slots.accessories ?? []).map((item) => item.id),
    ].filter((id): id is string => typeof id === 'string'))).slice(0, shakeMax);
    const sameAsCurrent = (ids: string[]) =>
      ids.length === selectedGarmentIds.length && ids.every((id) => selectedGarmentIds.includes(id));

    // Dùng đúng dịp và thời tiết đang hiện trên thẻ.
    const result = recommendOutfits(garmentItems, occasion, currentWeather, undefined, { random: Math.random });
    const listKey = result.outfits.map((outfit) => outfit.id).join('|');
    if (listKey !== lastShakeListRef.current) {
      lastShakeListRef.current = listKey;
      lastShakeIndexRef.current = -1;
    }
    let pickedIndex = -1;
    let pickedIds: string[] = [];
    // Quay vòng danh sách bộ máy trả về, lấy bộ đầu tiên khác bộ đang chọn.
    for (let step = 1; step <= result.outfits.length; step += 1) {
      const index = (lastShakeIndexRef.current + step) % result.outfits.length;
      const ids = idsOf(result.outfits[index]);
      if (ids.length >= 2 && !sameAsCurrent(ids)) {
        pickedIndex = index;
        pickedIds = ids;
        break;
      }
    }
    // Không còn bộ nào khác trong danh sách (bộ dự phòng, hoặc bộ máy chỉ ra được một bộ):
    // ghép ngẫu nhiên từ tủ đồ theo thời tiết vài lần cho tới khi ra bộ khác bộ đang chọn.
    if (pickedIndex === -1) {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        const picked = pickOutfit(garmentItems, { random: Math.random, maxItems: shakeMax, weather: currentWeather });
        const ids = Array.from(new Set(picked.ids)).slice(0, shakeMax);
        if (ids.length >= 2 && !sameAsCurrent(ids)) {
          pickedIds = ids;
          break;
        }
      }
      if (pickedIds.length === 0) {
        haptic.light();
        setNotice({ tone: 'info', text: 'Tủ đồ chưa đủ món để phối bộ khác.' });
        return;
      }
    } else {
      lastShakeIndexRef.current = pickedIndex;
    }
    haptic.medium();
    setSelected(pickedIds);
    setNotice({ tone: 'info', text: 'Đã phối ngẫu nhiên ' + pickedIds.length + ' món đồ.' });
  });
  const loading = person.data === undefined || garments.data === undefined || results.data === undefined || plans.data === undefined;
  const loadError = person.error ?? garments.error ?? results.error ?? plans.error;
  if (loadError) return <ScreenError message={loadError instanceof Error ? loadError.message : 'Không thể mở phòng thử.'} onRetry={() => { void person.refetch(); void garments.refetch(); void results.refetch(); void plans.refetch(); }}/>;
  if (loading) return <ScreenLoading variant="cards" label="Đang chuẩn bị phòng thử…"/>;

  const maxSelected = plans.data!.current.entitlements.selectedGarments;
  const latestFront = results.data!.items.find((item) => item.angle === 'front');
  const latestBack = results.data!.items.find((item) => item.angle === 'back');
  const mutationError = upload.error ?? deletePerson.error ?? activatePerson.error ?? deleteHistory.error ?? generate.error;
  const exhausted = mutationError instanceof ApiError && mutationError.status === 402;
  const mutationTitle = exhausted
    ? 'Bạn đã dùng hết lượt tạo ảnh.'
    : upload.error
      ? 'Chưa thể tải ảnh'
      : deletePerson.error
        ? 'Chưa thể gỡ ảnh'
        : activatePerson.error
          ? 'Chưa thể dùng lại ảnh'
          : deleteHistory.error
            ? 'Chưa thể xoá ảnh'
            : 'Chưa thể tạo ảnh';
  const toggle = (id: string) => {
    let available = selected.filter((itemId) => garmentItems.some((item) => item.id === itemId));
    if (available.includes(id)) {
      setNotice(null);
      haptic.select();
      setSelected(available.filter((item) => item !== id));
      return;
    }
    // Đồ một mảnh chiếm cả ô áo trong lẫn ô quần: chọn bên này thì bỏ bên kia.
    const category = garmentItems.find((item) => item.id === id)?.category;
    const conflicts: Garment['category'][] = category === 'onepiece' ? ['tops', 'bottoms'] : category === 'tops' || category === 'bottoms' ? ['onepiece'] : [];
    const replaced = available.filter((itemId) => conflicts.includes(garmentItems.find((item) => item.id === itemId)?.category as Garment['category']));
    available = available.filter((itemId) => !replaced.includes(itemId));
    if (available.length >= maxSelected) {
      // Không im lặng bỏ qua lần chạm: nói rõ vì sao chưa chọn được.
      haptic.warning();
      setNotice({ tone: 'info', text: 'Tối đa ' + maxSelected + ' món mỗi lần phối.' });
      return;
    }
    haptic.select();
    setNotice(replaced.length > 0
      ? { tone: 'info', text: category === 'onepiece' ? 'Đồ một mảnh thay cho áo trong và quần đã chọn.' : 'Đã bỏ đồ một mảnh để mặc áo và quần riêng.' }
      : null);
    setSelected([...available, id]);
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
      setNotice({ tone: 'info', text: `Mục Outfit đã đầy (${outfitLimit} bộ theo gói). Xoá bớt outfit cũ hoặc nâng gói để tạo thêm.` });
      return;
    }
    setNotice(null); upload.reset(); deletePerson.reset(); resetPersonHistory(); generate.mutate(angle);
  };

  const personItem = person.data!.item;
  const selectedItems = selectedGarmentIds
    .map((id) => garmentItems.find((item) => item.id === id))
    .filter((item): item is Garment => Boolean(item));
  const visibleSelected = selectedItems.slice(0, 3);
  const hiddenCount = selectedItems.length - visibleSelected.length;
  const preview = latestFront?.imageUrl ?? personItem?.imageUrl ?? null;
  const generatingFront = generate.isPending && generate.variables === 'front';
  const canGenerate = !generate.isPending && Boolean(personItem) && selectedGarmentIds.length > 0 && privacyConsent && !outfitsFull;
  const generateHint = outfitsFull
    ? `Mục Outfit đã đầy (${outfitLimit} bộ). Xoá bớt hoặc nâng gói để tạo thêm.`
    : !personItem
    ? 'Thêm ảnh toàn thân để bắt đầu.'
    : selectedGarmentIds.length === 0
      ? 'Chọn món đồ bên dưới để phối.'
      : !privacyConsent
        ? 'Tích ô đồng ý ở trên để tạo outfit.'
        : null;

  // Thứ tự theo đúng các bước: ảnh + món đã chọn, (có kết quả thì) thao tác với kết quả, chọn đồ, tạo.
  // Nút Tạo được ghim ở đáy màn, luôn thấy được; ô đồng ý dùng ảnh nằm ngay trên nút.
  return <View style={{ flex: 1, backgroundColor: colors.background }}>
  <ScrollView contentInsetAdjustmentBehavior="automatic" scrollEventThrottle={16} onScroll={onChromeScroll} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.xl, gap: spacing.lg }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <View style={{ width: '36%', gap: spacing.sm }}>
        {visibleSelected.length === 0
          ? <Pressable accessibilityRole="button" accessibilityLabel="Chọn món đồ" onPress={onOpenWardrobe} style={({ pressed }) => ({ aspectRatio: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: radius.lg, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}>
              <AppIcon name="plus" size={22} color={brand.primary}/>
              <AppText variant="caption" style={{ textAlign: 'center' }}>Chọn đồ bên dưới</AppText>
            </Pressable>
          : visibleSelected.map((item, index) => <Animated.View key={item.id} entering={ZoomIn.duration(220)} style={{ aspectRatio: 1, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 2px 10px rgba(20, 26, 60, 0.06)' }}>
              <Image source={protectedImageSource(item.frontProcessedUrl, session?.access_token, 320)} style={{ flex: 1, margin: spacing.sm }} contentFit="contain"/>
              <RemoveBadge name={item.name} onPress={() => { haptic.select(); setNotice(null); setSelected((current) => current.filter((id) => id !== item.id)); }}/>
              {index === visibleSelected.length - 1 && hiddenCount > 0 && <View style={{ position: 'absolute', bottom: 6, right: 6, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.full, backgroundColor: brand.primary }}><AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700' }}>+{hiddenCount}</AppText></View>}
            </Animated.View>)}
      </View>
      <AppIcon name="arrow" size={26} color={brand.primary}/>
      <View style={{ flex: 1 }}>
        {preview
          ? <OutfitAngles
              front={preview}
              back={latestFront ? latestBack?.imageUrl : null}
              onPressImage={(uri, angle) => router.push({ pathname: '/image-viewer', params: { uri, title: !latestFront ? 'Ảnh toàn thân' : angle === 'back' ? 'Outfit · góc sau' : 'Outfit · góc trước' } })}
              overlay={generate.isPending
                ? <GeneratingOverlay key={generate.submittedAt} angle={generate.variables ?? 'front'} garments={selectedItems}/>
                : revealFrom ? <RevealOverlay key={revealFrom} from={revealFrom} onDone={clearReveal}/> : null}
            />
          : <Pressable accessibilityRole="button" accessibilityLabel="Thêm ảnh toàn thân" onPress={startUpload} disabled={upload.isPending} style={({ pressed }) => ({ width: '100%', aspectRatio: 3 / 5, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, opacity: pressed ? 0.7 : 1 })}>
              <AppIcon name="photo" size={32} color={brand.primary}/>
              <AppText variant="headline" style={{ textAlign: 'center' }}>{upload.isPending ? 'Đang tải ảnh…' : 'Thêm ảnh toàn thân'}</AppText>
              <AppText variant="caption" style={{ textAlign: 'center' }}>Ảnh rõ người, đủ sáng</AppText>
            </Pressable>}
      </View>
    </View>
    {/* Luôn có chỗ đổi/tải ảnh toàn thân, kể cả khi ô bên trên đang hiện ảnh kết quả cũ. */}
    <View style={{ gap: spacing.sm, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        {personItem
          ? <PreviewableImage uri={personItem.imageUrl} title="Ảnh toàn thân" style={{ width: 56, height: 72, borderRadius: radius.md, backgroundColor: colors.groupedBackground }} contentFit="cover"/>
          : <View style={{ width: 56, height: 72, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.groupedBackground }}><AppIcon name="photo" size={24} color={brand.primary}/></View>}
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="headline">Ảnh của bạn</AppText>
          <AppText variant="caption">{personItem ? 'Dùng cho mọi lần thử đồ.' : 'Chọn ảnh toàn thân, rõ người và đủ sáng.'}</AppText>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <AppButton title={personItem ? 'Đổi ảnh' : 'Chọn ảnh toàn thân'} variant="secondary" loading={upload.isPending} onPress={startUpload} style={{ flex: 1 }}/>
        {personItem && <AppButton title="Gỡ ảnh" variant="destructive" loading={deletePerson.isPending} disabled={upload.isPending} onPress={() => Alert.alert(
          'Gỡ ảnh đã tải lên?',
          'Chỉ ảnh toàn thân sẽ bị gỡ.',
          [
            { text: 'Huỷ', style: 'cancel' },
            { text: 'Gỡ ảnh', style: 'destructive', onPress: startDelete },
          ],
        )} style={{ flex: 1 }}/>}
      </View>
      {personHistory.data && <PersonImageHistoryStrip
        items={personHistory.data.items}
        max={personHistory.data.max}
        busyId={historyBusyId}
        disabled={Boolean(historyBusyId) || upload.isPending || deletePerson.isPending || generate.isPending}
        onSelect={(item) => startHistoryAction(() => activatePerson.mutate(item))}
        onDelete={(item) => startHistoryAction(() => deleteHistory.mutate(item))}/>}
    </View>
    {(latestFront || livePreview.data?.enabled) && <View style={{ gap: spacing.sm }}>
      {livePreview.data?.enabled && <AppButton
        title={`Thử trực tiếp ${livePreview.data.sessionSeconds} giây bằng camera`}
        icon="camera"
        variant="secondary"
        onPress={() => router.push({ pathname: '/live-preview', params: selectedGarmentIds[0] ? { garmentId: selectedGarmentIds[0] } : {} })}/>}
      {latestFront && <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {personItem && <AppButton title="Trước / Sau" icon="sparkles" variant="secondary" style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/compare', params: { before: personItem.imageUrl, after: latestFront.imageUrl } })}/>}
        <AppButton title="Chia sẻ" icon="link" variant="secondary" style={{ flex: 1 }}
          onPress={() => router.push({ pathname: '/share-card', params: { uri: latestFront.imageUrl } })}/>
      </View>}
      {latestFront && <AppButton title="Thêm góc sau" variant="secondary" loading={generate.isPending && generate.variables === 'back'} disabled={generate.isPending || selectedGarmentIds.length === 0 || !privacyConsent} onPress={() => startGenerate('back')}/>}
    </View>}
    {mutationError && <Notice tone="error" title={mutationTitle} text={exhausted ? 'Hãy đăng ký thêm để tiếp tục tạo ảnh.' : mutationError instanceof Error ? mutationError.message : 'Dịch vụ chưa được hỗ trợ, vui lòng thử ảnh khác.'}/>}
    {exhausted && <AppButton title="Xem các gói đăng ký" variant="secondary" onPress={() => router.push('/plans')}/>}
    {notice && <Notice key={notice.text} tone={notice.tone} text={notice.text} onDismiss={() => setNotice(null)} autoHideMs={notice.tone === 'success' ? 4000 : 7000}/>}
    <WeatherCard
      garments={garmentItems}
      maxItems={maxSelected}
      occasion={occasion}
      onOccasionChange={setOccasion}
      onWeatherChange={setCurrentWeather}
      onOpenWardrobe={onOpenWardrobe}
      onApply={(ids) => {
        setSelected(ids);
        setNotice({ tone: 'success', text: 'Đã chọn bộ gợi ý thời tiết.' });
      }}/>
    <View style={{ gap: spacing.sm }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ flex: 1 }}>
          <AppText variant="headline">Chọn món đồ</AppText>
          {garmentItems.length >= 2 && <AppText variant="caption">Lắc máy để phối ngẫu nhiên</AppText>}
        </View>
        <AppText variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{selectedGarmentIds.length}/{maxSelected}</AppText>
        {garmentItems.length > 0 && <Pressable
          accessibilityRole="button"
          accessibilityLabel={searchOpen ? 'Đóng tìm kiếm' : 'Tìm món đồ'}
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
          placeholder="Tìm theo tên hoặc loại đồ"
          placeholderTextColor={colors.secondaryLabel}
          returnKeyType="search"
          style={{ flex: 1, minHeight: 44, color: colors.label, fontSize: 16 }}
        />
        {search.length > 0 && <Pressable accessibilityRole="button" accessibilityLabel="Xoá từ khoá" hitSlop={8} onPress={() => setSearch('')}><AppIcon name="close" size={18} color={colors.secondaryLabel}/></Pressable>}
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
              {category === 'all' ? 'Tất cả' : categoryNames[category]}
            </AppText>
          </Pressable>;
        })}
      </ScrollView>}
      {garmentItems.length === 0
        ? <View style={{ paddingVertical: spacing.xl, alignItems: 'center', gap: spacing.sm, borderRadius: radius.xl, backgroundColor: colors.surface }}>
            <AppText variant="headline">Tủ đồ đang trống</AppText>
            <AppText variant="subhead" style={{ textAlign: 'center' }}>Thêm món đầu tiên trong mục Tủ đồ.</AppText>
            {onOpenWardrobe && <AppButton title="Mở Tủ đồ" variant="secondary" onPress={onOpenWardrobe}/>}
          </View>
        : visibleGarments.length === 0 && (!searchTerm || !hasNextPage)
          ? <AppText variant="subhead" style={{ paddingVertical: spacing.lg, textAlign: 'center' }}>{searchTerm ? 'Không tìm thấy món nào khớp “' + search.trim() + '”.' : 'Chưa có món nào thuộc loại này.'}</AppText>
          : <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: 2 }}>
            {visibleGarments.map((item) => {
              const active = selected.includes(item.id);
              return <PressableScale key={item.id} accessibilityRole="checkbox" accessibilityLabel={item.name} accessibilityState={{ checked: active }} onPress={() => toggle(item.id)} scaleTo={0.94} style={{ width: 112, gap: spacing.xs, padding: spacing.xs, borderRadius: radius.lg, borderCurve: 'continuous', borderWidth: 2, borderColor: active ? brand.primary : 'transparent', backgroundColor: colors.surface }}>
                <Image source={protectedImageSource(item.frontProcessedUrl, session?.access_token, 320)} style={{ width: '100%', height: 112, borderRadius: radius.md, backgroundColor: colors.groupedBackground }} contentFit="contain" transition={180}/>
                <AppText variant="caption" numberOfLines={1} style={{ paddingHorizontal: 2, color: active ? brand.primary : colors.secondaryLabel, fontWeight: active ? '700' : '500' }}>{item.name}</AppText>
                {active && <CheckBadge animated/>}
              </PressableScale>;
            })}
            {!searchTerm && garments.hasNextPage && <Pressable accessibilityRole="button" onPress={() => void garments.fetchNextPage()} disabled={garments.isFetchingNextPage} style={{ width: 112, alignItems: 'center', justifyContent: 'center', padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface }}><AppText variant="headline" style={{ textAlign: 'center', color: brand.primary }}>{garments.isFetchingNextPage ? 'Đang tải…' : 'Tải thêm'}</AppText></Pressable>}
          </ScrollView>}
    </View>
    {/* Tùy chọn ảnh, giống web: giữ dáng riêng cho góc trước/sau và giữ nền ảnh gốc. */}
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ fontWeight: '700', letterSpacing: 0.6, color: colors.secondaryLabel }}>TÙY CHỌN ẢNH</AppText>
      <View style={{ borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row' }}>
          <OptionToggle label="Giữ dáng trước" checked={preservePoseFront} onToggle={() => setPreservePoseFront((value) => !value)} style={{ flex: 1 }}/>
          <View style={{ width: 1, marginVertical: spacing.sm, backgroundColor: colors.separator }}/>
          <OptionToggle label="Giữ dáng sau" checked={preservePoseBack} onToggle={() => setPreservePoseBack((value) => !value)} style={{ flex: 1 }}/>
        </View>
        <View style={{ height: 1, backgroundColor: colors.separator }}/>
        <OptionToggle
          label="Giữ background ảnh gốc"
          detail={keepBackground ? 'Giữ nguyên bối cảnh ảnh gốc.' : 'Dùng nền studio trơn.'}
          checked={keepBackground}
          onToggle={() => setKeepBackground((value) => !value)}/>
      </View>
    </View>
  </ScrollView>
  <View style={{ gap: spacing.xs, paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: spacing.sm, backgroundColor: colors.background, borderTopWidth: 1, borderTopColor: colors.separator }}>
    {personItem && <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: privacyConsent }}
      accessibilityLabel="Đồng ý dùng ảnh để tạo outfit AI"
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => { haptic.select(); setPrivacyConsent((value) => !value); }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 36 }}>
      <Animated.View key={privacyConsent ? 'on' : 'off'} entering={privacyConsent ? ZoomIn.duration(180) : FadeIn.duration(120)}>
        <AppIcon name={privacyConsent ? 'checkboxOn' : 'checkboxOff'} size={22} color={privacyConsent ? brand.primary : colors.secondaryLabel}/>
      </Animated.View>
      <AppText variant="caption" style={{ flex: 1, color: colors.label }}>Đồng ý dùng ảnh để tạo outfit AI</AppText>
    </Pressable>}
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel="Tạo outfit ngay"
        accessibilityState={{ disabled: !canGenerate, busy: generatingFront }}
        disabled={!canGenerate}
        onPress={() => startGenerate('front')}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, minHeight: 54, borderRadius: radius.full, borderCurve: 'continuous', backgroundColor: brand.primary, opacity: !canGenerate && !generatingFront ? 0.45 : 1, boxShadow: canGenerate ? '0 8px 20px rgba(20, 26, 60, 0.22)' : undefined }}>
        {generatingFront
          ? <><ActivityIndicator color={colors.onBrand}/><AppText variant="headline" style={{ color: colors.onBrand }}>Đang tạo outfit…</AppText></>
          : <><AppIcon name="sparkles" size={22} color={colors.onBrand}/><AppText variant="headline" style={{ color: colors.onBrand, fontSize: 19 }}>Tạo outfit ngay</AppText></>}
      </PressableScale>
      {generateHint && <AppText variant="caption" style={{ textAlign: 'center' }}>{generateHint}</AppText>}
      {outfitsFull && <View style={{ flexDirection: 'row', justifyContent: 'center', gap: spacing.lg }}>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.navigate('/(tabs)/favorites')}>
          <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>Mở mục Outfit</AppText>
        </Pressable>
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => router.push('/plans')}>
          <AppText variant="caption" style={{ color: brand.primary, fontWeight: '700' }}>Xem các gói</AppText>
        </Pressable>
      </View>}
  </View>
  </View>;
}

/**
 * Lớp phủ trên ảnh trong lúc AI đang tạo outfit: nền "thở" nhẹ, các món đã chọn lần lượt bay vào
 * giữa ảnh như đang được mặc lên, mẹo phối đồ đổi mỗi vài giây, thanh tiến độ ước tính
 * (chạy chậm dần, dừng ở 92% tới khi có kết quả) và thời gian đã chờ.
 */
function GeneratingOverlay({ angle, garments }: { angle: 'front' | 'back'; garments: Garment[] }) {
  const brand = useBrandColors();
  const reduceMotion = useReducedMotion();
  const pulse = useSharedValue(0);
  const progress = useSharedValue(0);
  const [elapsed, setElapsed] = useState(0);
  const [tip, setTip] = useState(() => Math.floor(Math.random() * WAITING_TIPS.length));
  useEffect(() => {
    if (!reduceMotion) {
      pulse.set(withRepeat(withSequence(
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      ), -1));
    }
    progress.set(withTiming(0.92, { duration: EXPECTED_GENERATION_MS * 1.6, easing: Easing.out(Easing.cubic) }));
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const seconds = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(seconds);
      if (seconds > 0 && seconds % 5 === 0) setTip((value) => (value + 1) % WAITING_TIPS.length);
    }, 1000);
    return () => { cancelAnimation(pulse); cancelAnimation(progress); clearInterval(timer); };
  }, [pulse, progress, reduceMotion]);
  const backdrop = useAnimatedStyle(() => ({ opacity: 0.5 + pulse.get() * 0.2 }));
  const bar = useAnimatedStyle(() => ({ width: (progress.get() * 100) + '%' }));
  const flying = garments.slice(0, 4);
  return <Animated.View
    entering={FadeIn.duration(220)}
    exiting={FadeOut.duration(260)}
    accessibilityRole="progressbar"
    accessibilityLabel="Đang tạo outfit"
    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.xl, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
    <Animated.View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: brand.primary }, backdrop]}/>
    {!reduceMotion && flying.map((item, index) => <FlyingGarment key={item.id} garment={item} index={index} count={flying.length}/>)}
    <View style={{ alignItems: 'center', gap: spacing.sm, padding: spacing.md, width: '100%' }}>
      <AppIcon name="sparkles" size={30} color={colors.onBrand}/>
      <AppText variant="headline" style={{ color: colors.onBrand, textAlign: 'center' }}>{angle === 'front' ? 'Đang mặc thử…' : 'Đang tạo góc sau…'}</AppText>
      <View style={{ width: '70%', height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: 'rgba(255, 255, 255, 0.25)' }}>
        <Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: colors.onBrand }, bar]}/>
      </View>
      <AppText variant="caption" style={{ color: colors.onBrand, opacity: 0.85, textAlign: 'center', fontVariant: ['tabular-nums'] }}>{elapsed}s · thường mất 20–60 giây</AppText>
      <Animated.View key={tip} entering={FadeIn.duration(300)} exiting={FadeOut.duration(200)} style={{ minHeight: 34, paddingHorizontal: spacing.sm }}>
        <AppText variant="caption" style={{ color: colors.onBrand, textAlign: 'center', fontStyle: 'italic' }}>💡 {WAITING_TIPS[tip]}</AppText>
      </Animated.View>
    </View>
  </Animated.View>;
}

/** Một món đồ bay từ mép dưới vào giữa ảnh rồi mờ đi, lặp lại lệch nhịp với các món khác. */
function FlyingGarment({ garment, index, count }: { garment: Garment; index: number; count: number }) {
  const { session } = useAuth();
  const value = useSharedValue(0);
  useEffect(() => {
    const cycle = 2400;
    value.set(withDelay(index * (cycle / Math.max(count, 1)), withRepeat(withTiming(1, { duration: cycle, easing: Easing.inOut(Easing.cubic) }), -1)));
    return () => cancelAnimation(value);
  }, [count, index, value]);
  // Mỗi món xuất phát từ một góc khác nhau ở mép dưới.
  const startX = (index - (count - 1) / 2) * 70;
  const style = useAnimatedStyle(() => {
    const t = value.get();
    return {
      opacity: t < 0.15 ? t / 0.15 : t > 0.75 ? Math.max(0, (1 - t) / 0.25) : 1,
      transform: [
        { translateX: startX * (1 - t) },
        { translateY: 140 * (1 - t) - 20 },
        { scale: 0.9 - t * 0.5 },
        { rotate: (1 - t) * (index % 2 ? 18 : -18) + 'deg' },
      ],
    };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: 64, height: 64, borderRadius: 14, padding: 4, backgroundColor: 'rgba(255,255,255,0.92)' }, style]}>
    <Image source={protectedImageSource(garment.frontProcessedUrl, session?.access_token, 160)} style={{ flex: 1 }} contentFit="contain"/>
  </Animated.View>;
}

/** Nút X ở góc ô món đã chọn: bỏ món khỏi bộ đang phối. Vùng chạm mở rộng tới 44pt. */
/** Một dòng tùy chọn có ô tích, vùng chạm cao tối thiểu 44pt. */
function OptionToggle({ label, detail, checked, onToggle, style }: { label: string; detail?: string; checked: boolean; onToggle: () => void; style?: ViewStyle }) {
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

function RemoveBadge({ name, onPress }: { name: string; onPress: () => void }) {
  const brand = useBrandColors();
  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={'Bỏ ' + name + ' khỏi bộ đang phối'}
    hitSlop={10}
    onPress={onPress}
    style={({ pressed }) => ({ position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: 2, borderColor: colors.surface, opacity: pressed ? 0.7 : 1, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
    <AppIcon name="close" size={13} color={colors.onBrand}/>
  </Pressable>;
}

function CheckBadge({ animated = false }: { animated?: boolean }) {
  const brand = useBrandColors();
  return <Animated.View
    entering={animated ? ZoomIn.duration(180) : undefined}
    exiting={animated ? ZoomOut.duration(120) : undefined}
    style={{ position: 'absolute', top: 6, right: 6, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: 2, borderColor: colors.surface }}>
    <AppIcon name="check" size={13} color={colors.onBrand}/>
  </Animated.View>;
}
