import { useInfiniteQuery } from '@tanstack/react-query';
import { File, Paths } from 'expo-file-system';
import { Image } from 'expo-image';
import type { ImagePickerAsset } from 'expo-image-picker';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { Notice } from '@/components/notice';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { PageResponse, SavedOutfit } from '@/types/api';
import { t } from '@/i18n';

const OUTFIT_PAGE_SIZE = 60;
const VISIBLE_STEP = 9;
const MIME_BY_EXTENSION: Record<string, string> = { webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };

/** Tải ảnh mặt trước của một bộ đã lưu về bộ nhớ tạm, để đăng như ảnh chọn từ máy. */
async function outfitPhoto(outfit: SavedOutfit, accessToken?: string): Promise<ImagePickerAsset> {
  const source = protectedImageSource(outfit.frontImageUrl, accessToken);
  if (!source) throw new Error('outfit photo URL is invalid');
  const url = new URL(source.uri);
  const extension = url.pathname.split('.').pop()?.toLowerCase() ?? '';
  const mimeType = MIME_BY_EXTENSION[extension];
  if (!mimeType) throw new Error('outfit photo type is not supported');
  // proxy=1: máy chủ trả thẳng ảnh thay vì chuyển hướng sang R2, nơi không nhận kèm token của app.
  if (source.headers) url.searchParams.set('proxy', '1');
  const file = await File.downloadFileAsync(url.toString(), new File(Paths.cache, `outfit-${outfit.id}.${extension}`), { headers: source.headers, idempotent: true });
  return { uri: file.uri, width: 0, height: 0, mimeType, fileName: `outfit-${outfit.id}.${extension}` };
}

/** Chọn ảnh từ các bộ đã lưu cho màn Đăng ảnh. `max`: số ảnh còn thêm được. */
export function SavedOutfitPhotosSheet({ visible, max, onClose, onPick }: {
  visible: boolean;
  max: number;
  onClose: () => void;
  onPick: (assets: ImagePickerAsset[]) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const [picked, setPicked] = useState<SavedOutfit[]>([]);
  const [visibleCount, setVisibleCount] = useState(VISIBLE_STEP);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');
  const outfits = useInfiniteQuery({
    queryKey: ['saved-outfits', 'poll', 'pages'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => apiRequest<PageResponse<SavedOutfit>>('/api/generations/outfits?limit=' + OUTFIT_PAGE_SIZE + '&offset=' + pageParam),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: visible,
  });
  const items = useMemo(() => {
    const seen = new Set<string>();
    return (outfits.data?.pages.flatMap((page) => page.items) ?? []).filter((item) => !seen.has(item.id) && Boolean(seen.add(item.id)));
  }, [outfits.data?.pages]);

  const toggle = (outfit: SavedOutfit) => {
    haptic.select();
    setPicked((list) => list.some((item) => item.id === outfit.id)
      ? list.filter((item) => item.id !== outfit.id)
      : list.length >= max ? list : [...list, outfit]);
  };
  const confirm = async () => {
    setPreparing(true);
    setError('');
    try {
      onPick(await Promise.all(picked.map((outfit) => outfitPhoto(outfit, session?.access_token))));
      onClose();
    } catch {
      setError(t('Chưa lấy được ảnh bộ đồ. Vui lòng thử lại.'));
    } finally {
      setPreparing(false);
    }
  };

  return <BottomSheet
    visible={visible}
    title={t('Chọn từ bộ đã lưu')}
    dismissable={!preparing}
    onClose={onClose}
    onClosed={() => { setPicked([]); setVisibleCount(VISIBLE_STEP); setError(''); }}>
    {!outfits.data
      ? outfits.error
        ? <Notice tone="error" text={outfits.error instanceof Error ? outfits.error.message : t('Không thể tải dữ liệu.')}/>
        : <AppText variant="subhead">{t('Đang tải ảnh đã lưu…')}</AppText>
      : items.length === 0
        ? <AppText variant="subhead">{t('Bạn chưa có bộ đồ nào được lưu.')}</AppText>
        : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {items.slice(0, visibleCount).map((outfit) => {
              const order = picked.findIndex((item) => item.id === outfit.id);
              const on = order >= 0;
              const locked = preparing || (!on && picked.length >= max);
              return <Pressable
                key={outfit.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on, disabled: locked }}
                accessibilityLabel={outfit.title || 'Outfit'}
                disabled={locked}
                onPress={() => toggle(outfit)}
                style={{ width: '31%', aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', borderWidth: on ? 2.5 : 1, borderColor: on ? brand.primary : colors.separator, backgroundColor: colors.groupedBackground, opacity: locked && !on ? 0.5 : 1 }}>
                <Image source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)} style={{ flex: 1 }} contentFit="cover" transition={150}/>
                {on && <View style={{ position: 'absolute', top: 6, right: 6, minWidth: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary }}>
                  <AppText style={{ color: colors.onBrand, fontWeight: '800', fontSize: 12 }}>{order + 1}</AppText>
                </View>}
              </Pressable>;
            })}
          </View>}
    {(items.length > visibleCount || outfits.hasNextPage) && <AppButton title={t('Xem thêm')} variant="secondary" loading={outfits.isFetchingNextPage} onPress={() => {
      if (visibleCount + VISIBLE_STEP > items.length && outfits.hasNextPage) void outfits.fetchNextPage();
      setVisibleCount((value) => value + VISIBLE_STEP);
    }}/>}
    {error ? <Notice tone="error" text={error}/> : null}
    {items.length > 0 && <AppButton title={t('Dùng ảnh này')} loading={preparing} disabled={!picked.length} onPress={() => void confirm()}/>}
  </BottomSheet>;
}
