import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { GuideTarget } from '@/components/guide/guide-target';
import { AppIcon } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { haptic } from '@/services/haptics';
import { protectedImageSource } from '@/services/api-client';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { Garment } from '@/types/api';
import { extractPhotoCopy, intakeCopy } from '../../../src/shared/wardrobe/intake-copy';
import type { WardrobeLanguage } from '../../../src/shared/wardrobe/ui-language';
import { t } from '@/i18n';

type OutfitExtractCardProps = {
  extracting: boolean;
  /** Tủ đầy theo gói: không cho tách thêm. */
  full: boolean;
  maxItems: number;
  onCapture: () => void;
  onPick: () => void;
  /** Dán ảnh từ bộ nhớ tạm vào đúng luồng của thẻ này. */
  onPaste: () => void;
  language: WardrobeLanguage;
  sourceBusy?: boolean;
};

/**
 * Mục riêng trong Tủ đồ: chụp hoặc chọn 1 ảnh (bộ đang mặc, đồ trải phẳng, cả tủ đồ), AI nhận ra từng món
 * (áo, quần, giày, phụ kiện…) rồi tạo ảnh sản phẩm và thêm thẳng vào tủ.
 */
export function OutfitExtractCard({ extracting, full, maxItems, onCapture, onPick, onPaste, language, sourceBusy }: OutfitExtractCardProps) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  // Gói không có tách cả bộ (Free): vẫn cho "Thêm một món mỗi ảnh".
  const locked = !full && maxItems <= 0;
  const disabled = full || locked || sourceBusy;
  return <CollapsibleAddCard title={copy.heading} busy={extracting} note={full
    ? <AppText variant="caption" style={{ color: colors.destructive }}>{copy.full}</AppText>
    : locked ? <AppText variant="caption">{copy.notInPlan}</AppText> : null}>
    {extracting
      ? <ExtractProgress language={language}/>
      : <>
          <AppButton title={copy.camera} icon="camera" disabled={disabled} onPress={onCapture}/>
          <AppButton title={copy.choosePhoto} icon="photo" variant="secondary" disabled={disabled} onPress={onPick}/>
          <AppButton title={intakeCopy[language].paste} variant="secondary" disabled={disabled} onPress={onPaste}/>
        </>}
  </CollapsibleAddCard>;
}

/**
 * Thẻ thêm đồ thu gọn được: mặc định chỉ hiện tên và tam giác ngược, bấm để mở 3 lựa chọn xếp dọc.
 * Đang tách món thì luôn mở để thấy tiến trình.
 */
function CollapsibleAddCard({ title, busy, note, guided = false, children }: { title: string; busy?: boolean; note?: ReactNode; /** Hướng dẫn người mới chỉ vào thẻ này. */ guided?: boolean; children: ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const expanded = open || Boolean(busy);
  return <View style={{ gap: spacing.md, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <GuideTarget id={guided && !expanded ? 'add-open' : undefined} press={() => setOpen(true)}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ expanded }}
      accessibilityHint={expanded ? t('Thu gọn các lựa chọn') : t('Mở các lựa chọn thêm ảnh')}
      disabled={busy}
      hitSlop={{ top: 8, bottom: 8 }}
      onPress={() => { haptic.select(); setOpen((value) => !value); }}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32, opacity: pressed ? 0.7 : 1 })}>
      <AppText variant="headline" style={{ flex: 1 }}>{title}</AppText>
      <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
        <AppIcon name="triangleDown" size={18} color={colors.label}/>
      </View>
    </Pressable>
    </GuideTarget>
    {expanded && <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(120)}>
      <GuideTarget id={guided && !busy ? 'add-photo' : undefined} style={{ gap: spacing.sm }}>{children}</GuideTarget>
    </Animated.View>}
    {note}
  </View>;
}

/** Khung "Đang tách món bằng AI…": hiện ở thẻ của luồng đang chạy. */
function ExtractProgress({ language }: { language: WardrobeLanguage }) {
  const colors = useColors();
  const brand = useBrandColors();
  const copy = extractPhotoCopy[language];
  return <Animated.View entering={FadeIn.duration(220)} accessibilityRole="progressbar" accessibilityLabel={copy.working} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}>
    <ActivityIndicator color={brand.primary as string}/>
    <View style={{ flex: 1, gap: 2 }}>
      <AppText variant="headline">{copy.working}</AppText>
      <AppText variant="caption">{copy.wait}</AppText>
    </View>
  </Animated.View>;
}

type SingleItemCardProps = {
  /** Tủ đầy theo gói: không cho thêm. */
  full: boolean;
  /** Số ảnh chọn được mỗi lần (tối đa 5, trừ ảnh đang chờ xem lại). */
  maxPhotos: number;
  language: WardrobeLanguage;
  /** Lượt đang tách thuộc luồng này: hiện tiến trình thay cho các nút. */
  extracting?: boolean;
  sourceBusy?: boolean;
  onCapture: () => void;
  onPick: () => void;
  onPaste: () => void;
};

/**
 * Mục "Thêm một món mỗi ảnh": mỗi ảnh là đúng 1 món (ảnh có lộ món khác cũng bỏ qua), loại món chọn khi xem lại.
 * Chọn được nhiều ảnh một lần (tối đa 5). Gói Free cũng dùng được.
 */
export function SingleItemCard({ full, maxPhotos, language, extracting, sourceBusy, onCapture, onPick, onPaste }: SingleItemCardProps) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  const disabled = full || sourceBusy || maxPhotos <= 0;
  return <CollapsibleAddCard title={copy.single} busy={extracting} guided={!disabled} note={full ? <AppText variant="caption" style={{ color: colors.destructive }}>{copy.full}</AppText> : null}>
    {extracting
      ? <ExtractProgress language={language}/>
      : <>
          <AppButton title={copy.camera} icon="camera" variant="secondary" disabled={disabled} onPress={onCapture}/>
          <AppButton title={copy.chooseUpTo(Math.max(maxPhotos, 1))} icon="photo" variant="secondary" disabled={disabled} onPress={onPick}/>
          <AppButton title={intakeCopy[language].paste} variant="secondary" disabled={disabled} onPress={onPaste}/>
        </>}
  </CollapsibleAddCard>;
}

/** Món vừa thêm từ cả hai luồng (tách nhiều món / một món mỗi ảnh): khối riêng dưới hai thẻ, bấm để sửa nhanh. */
export function RecentExtractedStrip({ recent, accessToken, language, onOpenGarment }: {
  recent: Garment[];
  accessToken: string | undefined;
  language: WardrobeLanguage;
  onOpenGarment: (garment: Garment) => void;
}) {
  const colors = useColors();
  const copy = extractPhotoCopy[language];
  if (recent.length === 0) return null;
  return <Animated.View entering={FadeIn.duration(220)} style={{ gap: spacing.xs, padding: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 1px 3px rgba(20, 26, 60, 0.05)' }}>
    <AppText variant="caption" style={{ fontWeight: '700', color: colors.secondaryLabel }}>{copy.recent}</AppText>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
      {recent.map((garment) => <PressableScale
        key={garment.id}
        accessibilityRole="button"
        accessibilityLabel={t('Sửa ') + garment.name}
        onPress={() => onOpenGarment(garment)}
        style={{ width: 92, gap: 4 }}>
        <Image
          source={protectedImageSource(garment.frontProcessedUrl || garment.frontOriginalUrl, accessToken, 320)}
          style={{ width: 92, height: 92, borderRadius: radius.lg, backgroundColor: colors.groupedBackground }}
          contentFit="contain"
          transition={200}
        />
        <AppText variant="caption" numberOfLines={1} style={{ color: colors.label }}>{garment.name}</AppText>
      </PressableScale>)}
    </ScrollView>
  </Animated.View>;
}
