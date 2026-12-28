import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Platform, Pressable, Share, Switch, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { GuideTarget } from '@/components/guide/guide-target';
import { Notice } from '@/components/notice';
import { useNow } from '@/hooks/use-now';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource, webBaseUrl } from '@/services/api-client';
import { guide } from '@/services/guide-store';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { PageResponse, SavedOutfit, SharedPollLink } from '@/types/api';
import { appLocale, t } from '@/i18n';

const OUTFIT_PAGE_SIZE = 60;
/** Số outfit hiện mỗi lần (2 hàng), để công tắc và nút Tạo liên kết không bị đẩy ra xa. */
const VISIBLE_STEP = 6;
const linkOf = (slug: string) => webBaseUrl + '/p/' + slug;

/**
 * L25: bình chọn A/B bằng liên kết cho cả người chưa có tài khoản (giống web ShareOutfitPoll.tsx,
 * máy chủ /api/shared-polls). Liên kết mở trang web; app chưa nhận universal link / App Link.
 */
export function PollShareLinksSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const colors = useColors();
  const now = useNow(60_000);
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const { session } = useAuth();
  const [selected, setSelected] = useState<string[]>([]);
  const [visibleCount, setVisibleCount] = useState(VISIBLE_STEP);
  const [blind, setBlind] = useState(true);
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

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
  const links = useQuery({
    queryKey: ['shared-polls'],
    queryFn: () => apiRequest<{ items: SharedPollLink[] }>('/api/shared-polls'),
    enabled: visible,
  });
  const create = useMutation({
    mutationFn: () => apiRequest<SharedPollLink>('/api/shared-polls', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ a: selected[0], b: selected[1], blind, shareImages: consent }),
    }),
    onSuccess: (entry) => {
      haptic.success();
      queryClient.setQueryData<{ items: SharedPollLink[] }>(['shared-polls'], (old) => ({ items: [entry, ...(old?.items ?? [])] }));
      setSelected([]);
      setConsent(false);
      guide.complete('poll');
      void share(entry.slug);
    },
  });
  const revoke = useMutation({
    mutationFn: (slug: string) => apiRequest<void>('/api/shared-polls/' + encodeURIComponent(slug), { method: 'DELETE' }),
    onSuccess: (_result, slug) => {
      haptic.success();
      queryClient.setQueryData<{ items: SharedPollLink[] }>(['shared-polls'], (old) => ({ items: (old?.items ?? []).filter((item) => item.slug !== slug) }));
    },
  });

  const share = async (slug: string) => {
    try {
      // iOS nhận `url` (có xem trước liên kết); Android chỉ đọc `message`.
      await Share.share(Platform.OS === 'ios' ? { url: linkOf(slug) } : { message: linkOf(slug) });
    } catch {
      setNotice(t('Chưa mở được bảng chia sẻ. Hãy sao chép liên kết.'));
    }
  };
  const copy = async (slug: string) => {
    try {
      await Clipboard.setStringAsync(linkOf(slug));
      setNotice(t('Đã sao chép liên kết'));
    } catch {
      setNotice(t('Hãy sao chép địa chỉ của liên kết.'));
    }
  };
  const toggle = (id: string) => {
    haptic.select();
    setSelected((list) => list.includes(id) ? list.filter((item) => item !== id) : list.length >= 2 ? list : [...list, id]);
  };
  const busy = create.isPending || revoke.isPending;
  const error = create.error ?? revoke.error ?? (links.data ? null : links.error) ?? (outfits.data ? null : outfits.error);

  return <BottomSheet
    visible={visible}
    title={t('Chia sẻ bình chọn A/B')}
    onClose={onClose}
    onClosed={() => { create.reset(); revoke.reset(); setNotice(null); setSelected([]); setConsent(false); setVisibleCount(VISIBLE_STEP); }}>
    <AppText variant="subhead">{t('Ai có liên kết cũng bình chọn được, không cần tài khoản Fitsy. Liên kết hết hạn sau 24 giờ.')}</AppText>
    {!outfits.data
      ? (!outfits.error && <AppText variant="caption">{t('Đang tải ảnh đã lưu…')}</AppText>)
      : items.length < 2
        ? <AppText variant="subhead">{t('Lưu hai outfit để tạo bình chọn bằng liên kết.')}</AppText>
        : <View style={{ gap: spacing.sm }}>
            <AppText variant="caption">{t('Chọn hai ảnh mặt trước theo thứ tự A rồi B.')}</AppText>
            <GuideTarget id={visible && selected.length < 2 ? 'poll-pick' : undefined} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
              {items.slice(0, visibleCount).map((outfit) => {
                const order = selected.indexOf(outfit.id);
                const on = order >= 0;
                return <Pressable
                  key={outfit.id}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: on, disabled: busy || (!on && selected.length >= 2) }}
                  accessibilityLabel={(outfit.title || 'Outfit') + (on ? ' · ' + t('Bộ') + ' ' + (order === 0 ? 'A' : 'B') : '')}
                  disabled={busy || (!on && selected.length >= 2)}
                  onPress={() => toggle(outfit.id)}
                  style={{ width: '31%', aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', borderWidth: on ? 2.5 : 1, borderColor: on ? brand.primary : colors.separator, backgroundColor: colors.groupedBackground, opacity: !on && selected.length >= 2 ? 0.5 : 1 }}>
                  <Image source={protectedImageSource(outfit.frontImageUrl, session?.access_token, 320)} style={{ flex: 1 }} contentFit="cover" transition={150}/>
                  {on && <View style={{ position: 'absolute', top: 6, right: 6, minWidth: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary }}>
                    <AppText style={{ color: colors.onBrand, fontWeight: '800', fontSize: 12 }}>{order === 0 ? 'A' : 'B'}</AppText>
                  </View>}
                </Pressable>;
              })}
            </GuideTarget>
            {(items.length > visibleCount || outfits.hasNextPage) && <AppButton title={t('Xem thêm')} variant="secondary" loading={outfits.isFetchingNextPage} onPress={() => {
              if (visibleCount + VISIBLE_STEP > items.length && outfits.hasNextPage) void outfits.fetchNextPage();
              setVisibleCount((value) => value + VISIBLE_STEP);
            }}/>}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText variant="body" style={{ flex: 1 }}>{t('Ẩn kết quả tới khi khách bỏ phiếu')}</AppText>
              <Switch value={blind} onValueChange={setBlind} accessibilityLabel={t('Ẩn kết quả tới khi khách bỏ phiếu')}/>
            </View>
            <GuideTarget id={visible && selected.length === 2 && !consent ? 'poll-consent' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText variant="body" style={{ flex: 1 }}>{t('Cho bất kỳ ai có liên kết xem hai ảnh trong 24 giờ')}</AppText>
              <Switch value={consent} onValueChange={setConsent} accessibilityLabel={t('Cho bất kỳ ai có liên kết xem hai ảnh trong 24 giờ')}/>
            </GuideTarget>
            <GuideTarget id={visible && !busy && consent && selected.length === 2 ? 'poll-submit' : undefined} press={() => create.mutate()}>
              <AppButton title={t('Tạo liên kết')} icon="link" loading={create.isPending} disabled={busy || !consent || selected.length !== 2} onPress={() => create.mutate()}/>
            </GuideTarget>
          </View>}
    {(links.data?.items.length ?? 0) > 0 && <View style={{ gap: spacing.xs, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface }}>
      {links.data!.items.map((link, index) => {
        const expired = link.expires <= now;
        return <View key={link.slug} style={{ gap: 4, paddingVertical: spacing.xs, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.separator }}>
          <AppText variant="headline" style={{ fontSize: 15 }}>{t('Bình chọn ·')}{' '}{new Date(link.expires).toLocaleString(appLocale())}{expired ? ' · ' + t('Đã kết thúc') : ''}</AppText>
          {link.totals && <AppText variant="caption">{t('Bộ')}{' '}A · {link.totals.A}{t(' phiếu')}, {t('Bộ')}{' '}B · {link.totals.B}{t(' phiếu')}</AppText>}
          <View style={{ flexDirection: 'row', gap: spacing.md }}>
            {!expired && <LinkAction label={t('Chia sẻ')} onPress={() => void share(link.slug)}/>}
            {!expired && <LinkAction label={t('Sao chép')} onPress={() => void copy(link.slug)}/>}
            <LinkAction label={t('Thu hồi')} destructive disabled={busy} onPress={() => revoke.mutate(link.slug)}/>
          </View>
        </View>;
      })}
    </View>}
    {notice && <Notice tone="success" text={notice} autoHideMs={2500} onDismiss={() => setNotice(null)}/>}
    {error && <Notice tone="error" text={error instanceof Error ? error.message : t('Thao tác chưa thành công.')}/>}
  </BottomSheet>;
}

function LinkAction({ label, onPress, destructive = false, disabled = false }: { label: string; onPress: () => void; destructive?: boolean; disabled?: boolean }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <Pressable accessibilityRole="button" disabled={disabled} hitSlop={8} onPress={onPress} style={{ minHeight: 32, justifyContent: 'center', opacity: disabled ? 0.5 : 1 }}>
    <AppText variant="caption" style={{ fontWeight: '700', color: destructive ? colors.destructive : brand.primary }}>{label}</AppText>
  </Pressable>;
}
