import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition, useReducedMotion } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { OccasionChips } from '@/components/recommendation/occasion-chips';
import { OutfitPreview } from '@/components/recommendation/outfit-preview';
import { OutfitThumbnails } from '@/components/recommendation/outfit-thumbnails';
import { SavedLooks } from '@/components/recommendation/saved-looks';
import { SkeletonBlock } from '@/components/skeleton';
import {
  readWeatherCity,
  localDate,
  readWeatherLocationAsked,
  readWeatherPlace,
  writeWeatherCity,
  writeWeatherLocationAsked,
  writeWeatherPlace,
  type SavedPlace,
} from '@/services/device-store';
import { haptic } from '@/services/haptics';
import { LOCATE_ERROR, locateForWeather } from '@/services/location';
import {
  addSavedLook,
  clearWornDay,
  deleteSavedLook,
  fetchSavedLooks,
  fetchWornLog,
  MAX_LOOK_ITEMS,
  migrateLocalLooks,
  MIN_LOOK_ITEMS,
  recentlyWornIds,
  savedLooksQueryKey,
  setWornDay,
  withoutSavedLook,
  withSavedLook,
  withWornDay,
  wornLogQueryKey,
  type SavedLook,
  type WornDay,
} from '@/services/looks-api';
import { affinityQueryKey, fetchAffinity, sendOutfitFeedback } from '@/services/feedback-api';
import {
  getDefaultOccasion,
  recommendOutfits,
  swapSlotGarment,
  type Occasion,
  type RecommendedOutfit,
} from '@/services/recommendation';
import { CITIES, DEFAULT_CITY, describeWeather, fetchWeather, type City, type WeatherNow } from '@/services/weather';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { Garment } from '@/types/api';

const GPS_ID = 'gps';

/**
 * Thẻ chỉ chạy hiệu ứng vào ở lần mở đầu tiên trong phiên; mở lại màn (đã có dữ liệu cache)
 * thì hiện ngay để không nhấp nháy. Đặt ngoài component vì thẻ bị tháo/gắn lại khi đổi tab.
 */
let cardHasAnimatedOnce = false;

// Tham chiếu cố định khi chưa tải xong, để useMemo phía dưới không tính lại mỗi lần render.
const NO_SAVED_LOOKS: SavedLook[] = [];
const NO_WORN_DAYS: WornDay[] = [];
// Ghi bộ đã lưu / lịch sử chạy lần lượt theo thứ tự bấm, nên kết quả cuối khớp lần bấm cuối.
const SAVED_LOOKS_WRITE = ['saved-looks', 'write'];
const WORN_LOG_WRITE = ['worn-log', 'write'];
const RETRY_NOTICE = 'Kiểm tra kết nối rồi thử lại.';

type WeatherCardProps = {
  garments: Garment[];
  maxItems: number;
  occasion?: Occasion;
  onOccasionChange?: (occasion: Occasion) => void;
  onWeatherChange?: (weather: WeatherNow | null) => void;
  onApply: (ids: string[]) => void;
  onOpenWardrobe?: () => void;
};

/**
 * Thẻ "HÔM NAY MẶC GÌ?":
 * - Hiển thị thời tiết thành phố đã chọn (hoặc GPS).
 * - Bộ máy gợi ý outfit dùng chung rule-engine với web: theo 4 dịp, nhiệt độ và hoàn cảnh.
 * - Cho phép đổi riêng từng món đồ tại chỗ (swapGarmentInOutfit).
 * - Hiển thị khoảng trống tủ đồ kèm nút "Thêm món đồ" khi thiếu trang phục.
 */
export function WeatherCard({
  garments,
  maxItems,
  occasion: propOccasion,
  onOccasionChange,
  onWeatherChange,
  onApply,
  onOpenWardrobe,
}: WeatherCardProps) {
  const brand = useBrandColors();
  const reduceMotion = useReducedMotion();
  const queryClient = useQueryClient();
  // Chỉ bỏ hiệu ứng khi mở lại màn mà đã có sẵn thời tiết trong cache (nội dung hiện ngay);
  // nếu phải tải lại từ đầu thì vẫn cho nội dung hiện dần như lần đầu.
  const [animatedBefore] = useState(
    () => cardHasAnimatedOnce && queryClient.getQueriesData({ queryKey: ['weather'] }).some(([, data]) => data !== undefined),
  );
  useEffect(() => {
    cardHasAnimatedOnce = true;
  }, []);
  // Người dùng đã tự chọn nơi xem thời tiết (bấm thành phố hoặc "Vị trí hiện tại"):
  // việc tự định vị lúc mở thẻ không được ghi đè lựa chọn đó.
  const userChoseRef = useRef(false);
  // Mỗi lần bấm "Vị trí hiện tại" hoặc chọn thành phố tăng số này; kết quả GPS về muộn của lần cũ bị bỏ qua.
  const locateSeqRef = useRef(0);

  // Trạng thái vị trí & thành phố
  const [cityId, setCityId] = useState<string | null>(null);
  const [firstUse, setFirstUse] = useState(false);
  const [place, setPlace] = useState<SavedPlace | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<{ text: string; settings: boolean } | null>(null);
  const [picking, setPicking] = useState(false);
  const [requestingLocationContext, setRequestingLocationContext] = useState(false);
  const [initialLocating, setInitialLocating] = useState(true);
  // Đang làm mới toạ độ GPS im lặng lúc mở thẻ: khoá chip vị trí để không chạy hai lần GPS song song.
  const [refreshingGps, setRefreshingGps] = useState(false);

  // Trạng thái dịp (mặc định thứ 2-6: Đi làm, cuối tuần: Dạo phố)
  const [internalOccasion, setInternalOccasion] = useState<Occasion>(getDefaultOccasion);
  const occasion = propOccasion ?? internalOccasion;

  // Bộ đang xem được nhớ theo id (không theo vị trí trong danh sách), để khi tủ đồ tải thêm
  // và thứ tự gợi ý đổi thì vẫn giữ đúng bộ người dùng đang xem và phần đổi món của họ.
  const [selectedBaseId, setSelectedBaseId] = useState<string | null>(null);
  const [swapOverride, setSwapOverride] = useState<{ baseId: string; outfit: RecommendedOutfit } | null>(null);
  // Lịch sử đã mặc và bộ đã lưu: lưu theo tài khoản trên máy chủ.
  const savedLooksQuery = useQuery({
    queryKey: savedLooksQueryKey,
    queryFn: ({ signal }) => fetchSavedLooks(signal),
    staleTime: 5 * 60_000,
  });
  const wornLogQuery = useQuery({
    queryKey: wornLogQueryKey,
    queryFn: ({ signal }) => fetchWornLog(signal),
    staleTime: 5 * 60_000,
  });
  // Gu học từ hành vi: không tải lại khi quay lại app để thứ tự gợi ý không nhảy giữa chừng.
  const affinityQuery = useQuery({
    queryKey: affinityQueryKey,
    queryFn: ({ signal }) => fetchAffinity(signal),
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
  const affinity = affinityQuery.data ?? null;
  const savedLooks = savedLooksQuery.data ?? NO_SAVED_LOOKS;
  const wornLog = wornLogQuery.data ?? NO_WORN_DAYS;
  const [lookNotice, setLookNotice] = useState<string | null>(null);

  // Lần đầu tải được cả hai từ máy chủ: đưa bản cũ chỉ lưu trên máy lên tài khoản (một lần),
  // rồi tải lại. Máy chủ không phản hồi thì giữ bản trên máy, lần mở app sau thử lại.
  const looksLoaded = savedLooksQuery.isSuccess && wornLogQuery.isSuccess;
  useEffect(() => {
    if (!looksLoaded) return;
    void migrateLocalLooks({
      looks: queryClient.getQueryData<SavedLook[]>(savedLooksQueryKey) ?? [],
      log: queryClient.getQueryData<WornDay[]>(wornLogQueryKey) ?? [],
    }).then((uploaded) => {
      if (!uploaded) return;
      void queryClient.invalidateQueries({ queryKey: savedLooksQueryKey });
      void queryClient.invalidateQueries({ queryKey: wornLogQueryKey });
    });
  }, [looksLoaded, queryClient]);

  /** Lỗi ghi: chỉ trả lại bản trước khi không còn lần bấm nào sau đang chờ, rồi tải lại bản thật. */
  const rollback = <T,>(queryKey: readonly string[], mutationKey: string[], previous: T | undefined) => {
    if (queryClient.isMutating({ mutationKey }) <= 1) {
      if (previous === undefined) void queryClient.resetQueries({ queryKey });
      else queryClient.setQueryData(queryKey, previous);
    }
    void queryClient.invalidateQueries({ queryKey });
  };
  /** Ghi xong: lấy danh sách máy chủ trả về, trừ khi còn lần bấm sau đang chờ (lần đó sẽ ghi). */
  const settle = <T,>(queryKey: readonly string[], mutationKey: string[], data: T) => {
    if (queryClient.isMutating({ mutationKey }) <= 1) queryClient.setQueryData(queryKey, data);
  };

  const saveLookMutation = useMutation({
    mutationKey: SAVED_LOOKS_WRITE,
    scope: { id: 'saved-looks' },
    mutationFn: (ids: string[]) => addSavedLook(ids),
    onMutate: async (ids) => {
      await queryClient.cancelQueries({ queryKey: savedLooksQueryKey });
      const previous = queryClient.getQueryData<SavedLook[]>(savedLooksQueryKey);
      queryClient.setQueryData<SavedLook[]>(savedLooksQueryKey, withSavedLook(previous ?? [], ids));
      return { previous };
    },
    onSuccess: (looks) => settle(savedLooksQueryKey, SAVED_LOOKS_WRITE, looks),
    onError: (_error, _ids, context) => {
      rollback(savedLooksQueryKey, SAVED_LOOKS_WRITE, context?.previous);
      setLookNotice(`Chưa lưu được bộ này. ${RETRY_NOTICE}`);
    },
  });

  const removeLookMutation = useMutation({
    mutationKey: SAVED_LOOKS_WRITE,
    scope: { id: 'saved-looks' },
    mutationFn: (look: SavedLook) => deleteSavedLook(look),
    onMutate: async (look) => {
      await queryClient.cancelQueries({ queryKey: savedLooksQueryKey });
      const previous = queryClient.getQueryData<SavedLook[]>(savedLooksQueryKey);
      queryClient.setQueryData<SavedLook[]>(savedLooksQueryKey, withoutSavedLook(previous ?? [], look));
      return { previous };
    },
    onSuccess: (looks) => settle(savedLooksQueryKey, SAVED_LOOKS_WRITE, looks),
    onError: (_error, _look, context) => {
      rollback(savedLooksQueryKey, SAVED_LOOKS_WRITE, context?.previous);
      setLookNotice(`Chưa bỏ lưu được bộ này. ${RETRY_NOTICE}`);
    },
  });

  const wornMutation = useMutation({
    mutationKey: WORN_LOG_WRITE,
    scope: { id: 'worn-log' },
    // ids null: bỏ ghi nhận ngày đó.
    mutationFn: ({ date, ids }: { date: string; ids: string[] | null }) => (ids ? setWornDay(date, ids) : clearWornDay(date)),
    onMutate: async ({ date, ids }) => {
      await queryClient.cancelQueries({ queryKey: wornLogQueryKey });
      const previous = queryClient.getQueryData<WornDay[]>(wornLogQueryKey);
      queryClient.setQueryData<WornDay[]>(wornLogQueryKey, withWornDay(previous ?? [], date, ids));
      return { previous };
    },
    onSuccess: (log) => settle(wornLogQueryKey, WORN_LOG_WRITE, log),
    onError: (_error, { ids }, context) => {
      rollback(wornLogQueryKey, WORN_LOG_WRITE, context?.previous);
      setLookNotice(ids ? `Chưa ghi nhận được. ${RETRY_NOTICE}` : `Chưa bỏ ghi nhận được. ${RETRY_NOTICE}`);
    },
  });

  useEffect(() => {
    let active = true;
    // Sau mỗi bước chờ: nếu người dùng đã tự chọn nơi xem thì dừng, không ghi đè.
    const superseded = () => {
      if (!userChoseRef.current) return false;
      setInitialLocating(false);
      setRequestingLocationContext(false);
      return true;
    };
    void (async () => {
      try {
        const [savedId, savedPlace, asked] = await Promise.all([
          readWeatherCity(),
          readWeatherPlace(),
          readWeatherLocationAsked(),
        ]);
        if (!active) return;
        if (userChoseRef.current) {
          // Người dùng bấm chọn trước khi đọc xong lựa chọn đã lưu: vẫn giữ thành phố đã lưu làm nền,
          // để nếu định vị thất bại thì quay về đúng thành phố của họ, không phải thành phố mặc định.
          if (savedId !== null && savedId !== GPS_ID) setCityId((current) => current ?? savedId);
          superseded();
          return;
        }
        setPlace(savedPlace);

        if (savedId === GPS_ID) {
          // Người dùng đang dùng GPS: giữ GPS, làm mới tọa độ im lặng
          setCityId(GPS_ID);
          setFirstUse(false);
          if (savedPlace) {
            setInitialLocating(false);
            setRefreshingGps(true);
            const result = await locateForWeather({ prompt: false });
            if (active) setRefreshingGps(false);
            if (!active || !result.ok || superseded()) return;
            setPlace(result.place);
            void writeWeatherPlace(result.place);
            return;
          }
          // Có chọn GPS nhưng mất toạ độ đã lưu: vẫn "đang định vị" tới khi có kết quả, không hiện thành phố mặc định.
          const result = await locateForWeather({ prompt: false });
          if (!active || superseded()) return;
          setInitialLocating(false);
          if (result.ok) {
            setPlace(result.place);
            void writeWeatherPlace(result.place);
          } else {
            setCityId(DEFAULT_CITY.id);
          }
          return;
        }

        if (savedId !== null) {
          // Người dùng đã từng chọn tay một thành phố: tôn trọng lựa chọn đó, không tự chuyển sang GPS
          setCityId(savedId);
          setFirstUse(false);
          setInitialLocating(false);
          return;
        }

        // Lần đầu dùng (chưa lưu thành phố nào trong device-store)
        setFirstUse(true);

        // 1. Tự gọi locateForWeather({ prompt: false })
        const silentResult = await locateForWeather({ prompt: false });
        if (!active || superseded()) return;

        if (silentResult.ok) {
          // Đã có quyền thì dùng GPS ngay, lưu GPS như khi người dùng bấm chip
          setPlace(silentResult.place);
          setCityId(GPS_ID);
          setInitialLocating(false);
          void writeWeatherPlace(silentResult.place);
          void writeWeatherCity(GPS_ID);
          return;
        }

        // 2. Chưa có quyền và chưa hỏi: tự xin quyền MỘT lần ngay trong ngữ cảnh thẻ.
        // Chỉ hỏi khi lý do là chưa có quyền; GPS treo hay định vị tắt thì hỏi quyền cũng vô ích.
        if (!asked && silentResult.reason === 'denied') {
          void writeWeatherLocationAsked(true);
          setRequestingLocationContext(true);
          const promptResult = await locateForWeather({ prompt: true });
          if (!active || superseded()) return;
          setRequestingLocationContext(false);
          setInitialLocating(false);

          if (promptResult.ok) {
            setPlace(promptResult.place);
            setCityId(GPS_ID);
            void writeWeatherPlace(promptResult.place);
            void writeWeatherCity(GPS_ID);
            return;
          }
          // Bị từ chối hoặc bị chặn: dùng DEFAULT_CITY như cũ, không hiện lỗi đỏ khi việc tự hỏi bị từ chối
          setCityId(DEFAULT_CITY.id);
          return;
        }

        // Đã từng hỏi rồi nhưng chưa lưu thành phố: dùng DEFAULT_CITY
        setCityId(DEFAULT_CITY.id);
        setInitialLocating(false);
      } catch {
        if (!active || superseded()) return;
        setCityId(DEFAULT_CITY.id);
        setInitialLocating(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const city: City =
    cityId === GPS_ID && place
      ? { id: `gps:${place.latitude},${place.longitude}`, name: place.name, latitude: place.latitude, longitude: place.longitude }
      : CITIES.find((item) => item.id === cityId) ?? DEFAULT_CITY;
  const usingGps = cityId === GPS_ID && Boolean(place);
  // Chưa biết sẽ xem thời tiết ở đâu: đang đọc lựa chọn đã lưu, đang định vị lần đầu,
  // hoặc đã chọn GPS mà chưa có toạ độ. Lúc này không tải và không dùng thời tiết của nơi nào cả.
  const resolvingPlace = cityId === null || initialLocating || (cityId === GPS_ID && !place);

  const weather = useQuery({
    queryKey: ['weather', resolvingPlace ? 'pending' : city.id],
    queryFn: ({ signal }) => fetchWeather(city, signal),
    enabled: !resolvingPlace,
    staleTime: 30 * 60_000,
    retry: 1,
    // Toạ độ GPS được làm mới (lệch vài trăm mét) đổi khoá truy vấn: giữ thời tiết cũ trong lúc tải,
    // không quay về skeleton. Đổi sang thành phố khác thì không giữ, tránh hiện thời tiết sai nơi.
    placeholderData: (previous, previousQuery) =>
      city.id.startsWith('gps:') && String(previousQuery?.queryKey[1] ?? '').startsWith('gps:') ? previous : undefined,
  });

  useEffect(() => {
    onWeatherChange?.(weather.data ?? null);
  }, [weather.data, onWeatherChange]);

  // Chạy bộ máy gợi ý outfit dùng chung
  // Món đã mặc trong 3 ngày trước (không tính hôm nay) để bộ máy bớt gợi ý lặp lại.
  const recentWornIds = useMemo(() => recentlyWornIds(wornLog), [wornLog]);
  const recommendationResult = useMemo(
    () => recommendOutfits(garments, occasion, weather.data ?? null, recentWornIds, { affinity }),
    [garments, occasion, weather.data, recentWornIds, affinity]
  );
  const { outfits, gapInsights, isFallback } = recommendationResult;

  // Tính bộ đang xem ngay trong render: tìm theo id đã chọn, không còn thì về bộ tốt nhất.
  const selectedIndex = Math.max(0, outfits.findIndex((item) => item.id === selectedBaseId));
  const baseOutfit = outfits.length > 0 ? outfits[selectedIndex] : null;

  const activeOutfit = useMemo(() => {
    if (!baseOutfit) return null;
    if (swapOverride && swapOverride.baseId === baseOutfit.id) {
      // Kiểm tra xem mọi món trong bộ đã đổi vẫn còn trong garments
      const swapped = swapOverride.outfit;
      const swappedGarments = [
        swapped.slots.tops,
        swapped.slots.onepiece,
        swapped.slots.bottoms,
        swapped.slots.outerwear,
        swapped.slots.shoes,
        ...(swapped.slots.accessories ?? []),
      ].filter((g): g is Garment => Boolean(g));

      const allStillPresent = swappedGarments.every((sg) =>
        garments.some((g) => g.id === sg.id)
      );

      if (allStillPresent) {
        return swapped;
      }
    }
    return baseOutfit;
  }, [baseOutfit, swapOverride, garments]);

  const look = weather.data ? describeWeather(weather.data.code) : null;

  const applyCity = (id: string) => {
    setSwapOverride(null);
    setSelectedBaseId(null);
    setCityId(id);
    setPicking(false);
    setFirstUse(false);
    setLocateError(null);
    setInitialLocating(false);
    setRequestingLocationContext(false);
    void writeWeatherCity(id);
  };

  /** Người dùng tự chọn một thành phố: huỷ mọi lần định vị đang chờ. */
  const chooseCity = (id: string) => {
    haptic.select();
    userChoseRef.current = true;
    locateSeqRef.current += 1;
    setLocating(false);
    applyCity(id);
  };

  const locateMe = async () => {
    haptic.select();
    userChoseRef.current = true;
    const seq = ++locateSeqRef.current;
    setLocating(true);
    setLocateError(null);
    const result = await locateForWeather({ prompt: true });
    // Trong lúc chờ người dùng đã chọn thành phố khác hoặc bấm lại: bỏ kết quả cũ, không báo lỗi cũ.
    if (seq !== locateSeqRef.current) return;
    setLocating(false);
    if (!result.ok) {
      setLocateError({ text: LOCATE_ERROR[result.reason], settings: result.reason === 'blocked' });
      // Bấm chip lúc thẻ còn đang tự định vị: vẫn phải có nơi để xem thời tiết.
      // GPS mà chưa có toạ độ cũng tính là chưa có nơi: về thành phố mặc định.
      setCityId((current) => (current === null || (current === GPS_ID && !place) ? DEFAULT_CITY.id : current));
      setInitialLocating(false);
      setRequestingLocationContext(false);
      return;
    }
    setPlace(result.place);
    void writeWeatherPlace(result.place);
    applyCity(GPS_ID);
  };

  const handleOccasionChange = (next: Occasion) => {
    setSwapOverride(null);
    setSelectedBaseId(null);
    if (onOccasionChange) {
      onOccasionChange(next);
    } else {
      setInternalOccasion(next);
    }
  };

  const handleSwapGarment = (slotCategory: 'tops' | 'bottoms' | 'onepiece' | 'outerwear' | 'shoes') => {
    if (!activeOutfit || activeOutfit.isFallback || !baseOutfit) return;
    const removed = activeOutfit.slots[slotCategory];
    const swapped = swapSlotGarment(activeOutfit, slotCategory, garments, occasion, weather.data ?? null, affinity);
    if (swapped) {
      // Món bị đổi đi là tín hiệu "không hợp" với phần còn lại của bộ.
      if (removed) sendOutfitFeedback('swapped', outfitIds(activeOutfit), removed.id);
      setSwapOverride({ baseId: baseOutfit.id, outfit: swapped });
    }
  };

  const handleApply = () => {
    if (!activeOutfit) return;
    const rawIds = [
      activeOutfit.slots.tops?.id,
      activeOutfit.slots.onepiece?.id,
      activeOutfit.slots.bottoms?.id,
      activeOutfit.slots.outerwear?.id,
      activeOutfit.slots.shoes?.id,
      ...(activeOutfit.slots.accessories ?? []).map((a) => a.id),
    ].filter((id): id is string => typeof id === 'string');

    // Khử trùng id trước khi cắt theo maxItems
    const uniqueIds = Array.from(new Set(rawIds));

    haptic.success();
    if (!activeOutfit.isFallback) sendOutfitFeedback('applied', uniqueIds);
    onApply(uniqueIds.slice(0, maxItems));
  };

  const outfitIds = (outfit: RecommendedOutfit) => Array.from(new Set([
    outfit.slots.tops?.id,
    outfit.slots.onepiece?.id,
    outfit.slots.bottoms?.id,
    outfit.slots.outerwear?.id,
    outfit.slots.shoes?.id,
    ...(outfit.slots.accessories ?? []).map((item) => item.id),
  ].filter((id): id is string => typeof id === 'string')));
  const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  const activeIds = activeOutfit ? outfitIds(activeOutfit) : [];
  const todayEntry = wornLog.find((entry) => entry.date === localDate());
  const wornToday = Boolean(todayEntry && activeIds.length && sameSet(todayEntry.garmentIds, activeIds));
  const savedAlready = savedLooks.some((look) => activeIds.length > 0 && sameSet(look.garmentIds, activeIds));

  // Cập nhật lạc quan: giao diện đổi ngay, ghi lên máy chủ chạy nền; lỗi thì trả lại và báo.
  const handleWornToday = () => {
    if (!activeOutfit || activeIds.length === 0) return;
    haptic.select();
    const today = localDate();
    if (wornToday) {
      wornMutation.mutate({ date: today, ids: null });
      setLookNotice('Đã bỏ ghi nhận hôm nay.');
      return;
    }
    wornMutation.mutate({ date: today, ids: activeIds.slice(0, MAX_LOOK_ITEMS) });
    setLookNotice('Đã ghi nhận. Mấy ngày tới sẽ bớt gợi ý lại các món này.');
  };

  const handleSaveLook = () => {
    if (!activeOutfit || savedAlready) return;
    if (activeIds.length < MIN_LOOK_ITEMS) {
      setLookNotice(`Bộ cần ít nhất ${MIN_LOOK_ITEMS} món để lưu.`);
      return;
    }
    haptic.success();
    saveLookMutation.mutate(activeIds.slice(0, MAX_LOOK_ITEMS));
    setLookNotice('Đã lưu bộ này. Xem lại ở mục Bộ đã lưu.');
  };

  const handleRemoveLook = (look: SavedLook) => {
    haptic.warning();
    removeLookMutation.mutate(look);
    setLookNotice('Đã bỏ lưu một bộ.');
  };

  const handleNextOutfit = () => {
    if (outfits.length <= 1) return;
    haptic.light();
    if (activeOutfit && !activeOutfit.isFallback && activeIds.length > 0) sendOutfitFeedback('skipped', activeIds);
    setSwapOverride(null);
    setSelectedBaseId(outfits[(selectedIndex + 1) % outfits.length].id);
  };

  const goToWardrobe = () => {
    haptic.select();
    if (onOpenWardrobe) {
      onOpenWardrobe();
    } else {
      router.navigate('/(tabs)/wardrobe' as Href);
    }
  };

  // Hiệu ứng vào chỉ chạy ở lần mở đầu tiên; mở lại màn thì hiện ngay, tránh nhấp nháy.
  const skipEntering = reduceMotion || animatedBefore;
  // Chưa biết sẽ xem thời tiết ở đâu (đang đọc lựa chọn đã lưu hoặc đang định vị lần đầu).
  const cityLabel = resolvingPlace ? 'Đang định vị…' : city.name;

  // Đang tải thời tiết lần đầu hoặc đang lấy vị trí
  const isInitialWeatherLoading =
    !weather.data &&
    !weather.isError &&
    (cityId === null || initialLocating || weather.isLoading || weather.isPending);

  const locationChip = (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: usingGps, busy: locating || resolvingPlace, disabled: locating || resolvingPlace || refreshingGps }}
      accessibilityLabel="Dùng vị trí hiện tại"
      disabled={locating || resolvingPlace || refreshingGps}
      hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
      onPress={() => void locateMe()}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        minHeight: 34,
        paddingHorizontal: 12,
        paddingVertical: 6,
        borderRadius: radius.full,
        backgroundColor: usingGps ? brand.primary : colors.surface,
      }}>
      {locating || resolvingPlace ? (
        <ActivityIndicator size="small" color={(usingGps ? colors.onBrand : brand.primary) as string} />
      ) : (
        <AppIcon name="location" size={13} color={usingGps ? colors.onBrand : brand.primary} />
      )}
      <AppText
        variant="caption"
        style={{ fontWeight: '700', color: usingGps ? colors.onBrand : colors.secondaryLabel }}>
        Vị trí hiện tại
      </AppText>
    </Pressable>
  );

  return (
    <Animated.View
      entering={skipEntering ? undefined : FadeInDown.duration(300)}
      layout={reduceMotion ? undefined : LinearTransition.duration(200)}
      style={{
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: radius.xl,
        borderCurve: 'continuous',
        backgroundColor: brand.secondary,
      }}>
      {/* 1. Đầu thẻ: Thời tiết + Đổi thành phố (lệch nhịp 0ms) */}
      <Animated.View
        entering={skipEntering ? undefined : FadeInDown.duration(260).delay(0)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View
          accessible
          accessibilityRole="image"
          accessibilityLabel={look?.text ?? 'Thời tiết'}
          style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
          <AppIcon name={look?.icon ?? 'cloudSun'} size={28} color={brand.accent} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="caption" style={{ color: brand.accent, fontWeight: '800', letterSpacing: 0.6 }}>
            HÔM NAY MẶC GÌ?
          </AppText>
          {weather.data ? (
            <AppText variant="headline">
              {Math.round(weather.data.temperature)}°C · {look?.text}
              {weather.data.rainChance >= 30 ? ` · mưa ${weather.data.rainChance}%` : ''}
            </AppText>
          ) : (
            <AppText variant="subhead">
              {weather.isError
                ? 'Chưa tải được thời tiết · Mặc định 26°C'
                : requestingLocationContext
                  ? 'Đang lấy vị trí…'
                  : 'Đang xem trời…'}
            </AppText>
          )}
        </View>

        {/* Nút đổi thành phố: dùng AppIcon location */}
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel={resolvingPlace ? 'Đổi nơi xem thời tiết, đang định vị' : `Đổi nơi xem thời tiết, đang chọn ${city.name}`}
          scaleTo={0.96}
          hitSlop={8}
          onPress={() => setPicking((value) => !value)}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 4,
            minHeight: 34,
            maxWidth: 160,
            paddingHorizontal: 10,
            paddingVertical: 6,
            borderRadius: radius.full,
            backgroundColor: colors.surface,
          }}>
          {usingGps && <AppIcon name="location" size={12} color={brand.primary} />}
          <AppText
            variant="caption"
            numberOfLines={1}
            style={{ flexShrink: 1, color: brand.primary, fontWeight: '700' }}>
            {cityLabel}
          </AppText>
          <AppIcon name="chevronRight" size={12} color={brand.primary} />
        </PressableScale>
      </Animated.View>

      {/* Dòng chữ giải thích khi tự xin quyền vị trí lần đầu */}
      {requestingLocationContext && (
        <AppText variant="caption" style={{ color: colors.secondaryLabel }}>
          Dùng vị trí để xem thời tiết nơi bạn ở
        </AppText>
      )}

      {/* Dải chọn thành phố khi bấm mở */}
      {picking && (
        <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(160)}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.xs }}>
            {locationChip}
            {CITIES.map((item) => (
              <PressableScale
                key={item.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: !resolvingPlace && !usingGps && item.id === city.id }}
                accessibilityLabel={item.name}
                scaleTo={0.96}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                onPress={() => chooseCity(item.id)}
                style={{
                  minHeight: 34,
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: radius.full,
                  backgroundColor: !resolvingPlace && !usingGps && item.id === city.id ? brand.primary : colors.surface,
                }}>
                <AppText
                  variant="caption"
                  style={{
                    fontWeight: '700',
                    color: !resolvingPlace && !usingGps && item.id === city.id ? colors.onBrand : colors.secondaryLabel,
                  }}>
                  {item.name}
                </AppText>
              </PressableScale>
            ))}
          </ScrollView>
        </Animated.View>
      )}

      {firstUse && !picking && !usingGps && !requestingLocationContext && <View style={{ flexDirection: 'row' }}>{locationChip}</View>}
      {locateError && (
        <AppText variant="caption" style={{ color: colors.destructive }}>
          {locateError.text}
          {locateError.settings ? ' ' : ''}
          {locateError.settings && (
            <AppText
              variant="caption"
              style={{ color: brand.primary, fontWeight: '700' }}
              onPress={() => void Linking.openSettings()}>
              Mở Cài đặt
            </AppText>
          )}
        </AppText>
      )}

      {/* 2. Hàng chọn dịp (lệch nhịp 70ms) */}
      <Animated.View entering={skipEntering ? undefined : FadeInDown.duration(260).delay(70)}>
        <OccasionChips
          value={occasion}
          onChange={handleOccasionChange}
        />
      </Animated.View>

      {/* 3. Vùng nội dung chính: Đang tải / Trống / Bộ tốt nhất (lệch nhịp 140ms) */}
      <Animated.View
        entering={skipEntering ? undefined : FadeInDown.duration(260).delay(140)}
        layout={reduceMotion ? undefined : LinearTransition.duration(200)}>
        {isInitialWeatherLoading ? (
          // Đang tải thời tiết lần đầu / đang lấy vị trí: Skeleton cho hàng ảnh & vô hiệu hóa Thử ngay
          <View style={{ gap: spacing.sm }}>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              {[1, 2, 3, 4].map((key) => (
                <View key={key} style={{ flex: 1, maxWidth: 96, aspectRatio: 1 }}>
                  <SkeletonBlock width="100%" height="100%" rounded={radius.md} />
                </View>
              ))}
            </View>
            <SkeletonBlock width="55%" height={16} rounded={radius.sm} />
            <SkeletonBlock width="85%" height={14} rounded={radius.sm} />

            <View style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Thử ngay bộ này"
                accessibilityState={{ disabled: true }}
                disabled={true}
                scaleTo={1}
                style={{
                  flex: 1,
                  minHeight: 46,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.full,
                  backgroundColor: brand.primary,
                  opacity: 0.5,
                }}>
                <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: colors.onBrand, fontWeight: '700', fontSize: 15 }}>
                  Thử ngay
                </AppText>
              </PressableScale>

              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Xem bộ khác"
                accessibilityState={{ disabled: true }}
                disabled={true}
                scaleTo={1}
                style={{
                  flex: 1,
                  minHeight: 46,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.full,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: colors.separator,
                  opacity: 0.5,
                }}>
                <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: colors.label, fontWeight: '700', fontSize: 15 }}>
                  Bộ khác
                </AppText>
              </PressableScale>
            </View>
          </View>
        ) : activeOutfit ? (
          // Hiển thị bộ outfit gợi ý tốt nhất
          <View style={{ gap: spacing.sm }}>
            {/* Nếu đang dùng phương án dự phòng do tủ thiếu phân loại cơ bản */}
            {isFallback && gapInsights.length > 0 && (
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 5,
                  borderRadius: radius.md,
                  backgroundColor: colors.surface,
                }}>
                <AppIcon name="sparkles" size={13} color={brand.accent} />
                <AppText variant="caption" style={{ flex: 1, color: colors.secondaryLabel, fontSize: 11 }}>
                  {gapInsights[0].title}: {gapInsights[0].suggestedItem}
                </AppText>
              </View>
            )}

            <OutfitPreview
              outfit={activeOutfit}
              onSwapGarment={handleSwapGarment}
              canSwap={!activeOutfit.isFallback && garments.length > 1}
              skipInitialAnimation={skipEntering}
            />

            {/* 4. Hai nút hành động: Thử ngay (chính) & Bộ khác (phụ) (lệch nhịp 210ms) */}
            <Animated.View
              entering={skipEntering ? undefined : FadeInDown.duration(260).delay(210)}
              style={{ flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xs }}>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Thử ngay bộ này"
                scaleTo={0.97}
                onPress={handleApply}
                style={{
                  flex: 1,
                  minHeight: 46,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.full,
                  backgroundColor: brand.primary,
                }}>
                <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: colors.onBrand, fontWeight: '700', fontSize: 15 }}>
                  Thử ngay
                </AppText>
              </PressableScale>

              <PressableScale
                accessibilityRole="button"
                accessibilityLabel="Xem bộ khác"
                scaleTo={0.97}
                disabled={outfits.length <= 1}
                onPress={handleNextOutfit}
                style={{
                  flex: 1,
                  minHeight: 46,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: radius.full,
                  backgroundColor: colors.surface,
                  borderWidth: 1,
                  borderColor: colors.separator,
                  opacity: outfits.length <= 1 ? 0.5 : 1,
                }}>
                <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: colors.label, fontWeight: '700', fontSize: 15 }}>
                  Bộ khác
                </AppText>
              </PressableScale>
            </Animated.View>

            {/* Ghi nhận đã mặc và lưu bộ (không cần tạo ảnh AI) */}
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <PressableScale
                accessibilityRole="button"
                accessibilityState={{ selected: wornToday }}
                accessibilityLabel={wornToday ? 'Đã mặc hôm nay, chạm để bỏ ghi nhận' : 'Ghi nhận đã mặc bộ này hôm nay'}
                scaleTo={0.97}
                onPress={handleWornToday}
                style={{ flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, backgroundColor: wornToday ? brand.primary : 'transparent', borderWidth: 1, borderColor: wornToday ? brand.primary : colors.separator }}>
                <AppIcon name="check" size={15} color={wornToday ? colors.onBrand : brand.primary} />
                <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontWeight: '700', color: wornToday ? colors.onBrand : brand.primary }}>
                  {wornToday ? 'Đã mặc hôm nay' : 'Mặc hôm nay'}
                </AppText>
              </PressableScale>
              <PressableScale
                accessibilityRole="button"
                accessibilityState={{ disabled: savedAlready }}
                accessibilityLabel={savedAlready ? 'Bộ này đã được lưu' : 'Lưu bộ này'}
                disabled={savedAlready}
                scaleTo={0.97}
                onPress={handleSaveLook}
                style={{ flex: 1, flexDirection: 'row', gap: 6, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full, borderWidth: 1, borderColor: colors.separator, opacity: savedAlready ? 0.6 : 1 }}>
                <AppIcon name={savedAlready ? 'check' : 'plus'} size={15} color={brand.primary} />
                <AppText variant="caption" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ fontWeight: '700', color: brand.primary }}>
                  {savedAlready ? 'Đã lưu' : 'Lưu bộ'}
                </AppText>
              </PressableScale>
            </View>
            {lookNotice && (
              <AppText variant="caption" accessibilityLiveRegion="polite" style={{ color: colors.secondaryLabel }}>
                {lookNotice}
              </AppText>
            )}

            <SavedLooks
              looks={savedLooks}
              garments={garments}
              onApply={(_look, items) => {
                haptic.success();
                onApply(items.map((item) => item.id).slice(0, maxItems));
              }}
              onRemove={handleRemoveLook}
            />

            {/* 5. Gợi ý khác: dải thẻ nhỏ cuộn ngang (chỉ hiện khi có từ 2 bộ trở lên) */}
            <OutfitThumbnails
              outfits={outfits}
              selectedIndex={selectedIndex}
              onSelect={(index) => {
                setSwapOverride(null);
                setSelectedBaseId(outfits[index]?.id ?? null);
              }}
            />
          </View>
        ) : (
          // Trạng thái tủ đồ rỗng hoặc thiếu món không thể gợi ý
          <View style={{ gap: spacing.sm, paddingVertical: spacing.xs }}>
            <AppText variant="subhead" style={{ color: colors.label }}>
              {gapInsights.length > 0
                ? `${gapInsights[0].title}. ${gapInsights[0].description}`
                : 'Tủ đồ chưa đủ món để tạo gợi ý outfit.'}
            </AppText>
            {gapInsights.length > 0 && (
              <AppText variant="caption" style={{ color: colors.secondaryLabel }}>
                Gợi ý: {gapInsights[0].suggestedItem} ({gapInsights[0].benefitText})
              </AppText>
            )}

            <PressableScale
              accessibilityRole="button"
              accessibilityLabel="Thêm món đồ vào tủ đồ"
              scaleTo={0.97}
              onPress={goToWardrobe}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                minHeight: 46,
                borderRadius: radius.full,
                backgroundColor: brand.primary,
                marginTop: spacing.xs,
              }}>
              <AppIcon name="plus" size={18} color={colors.onBrand} />
              <AppText variant="headline" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={{ color: colors.onBrand, fontWeight: '700', fontSize: 15 }}>
                Thêm món đồ
              </AppText>
            </PressableScale>
          </View>
        )}
      </Animated.View>
    </Animated.View>
  );
}
