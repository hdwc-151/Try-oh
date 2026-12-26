import { Image } from 'expo-image';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture, useTapGesture, useSimultaneousGestures } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { HeaderInsetView } from '@/components/header-inset-view';
import { SegmentedControl } from '@/components/segmented-control';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { t } from '@/i18n';

const clamp01 = (value: number) => {
  'worklet';
  return Math.min(Math.max(value, 0), 1);
};

type Angle = 'front' | 'back';

/**
 * Màn xem outfit vừa tạo (mở khi bấm vào ảnh ở phòng thử):
 * góc trước so sánh ảnh gốc và outfit mới (kéo thanh dọc hoặc chạm vào một điểm), góc sau xem riêng,
 * kèm nút chia sẻ ảnh của góc đang xem.
 */
export default function CompareRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const params = useLocalSearchParams<{ before?: string; after?: string; back?: string; angle?: string }>();
  const before = typeof params.before === 'string' ? params.before : '';
  const after = typeof params.after === 'string' ? params.after : '';
  const back = typeof params.back === 'string' ? params.back : '';
  const [angle, setAngle] = useState<Angle>(params.angle === 'back' && back ? 'back' : 'front');
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const width = useSharedValue(0);
  const position = useSharedValue(0.5);
  const start = useSharedValue(0.5);

  const pan = usePanGesture({
    onBegin: () => {
      'worklet';
      start.set(position.get());
      scheduleOnRN(haptic.light);
    },
    onUpdate: (event) => {
      'worklet';
      if (width.get() > 0) position.set(clamp01(start.get() + event.translationX / width.get()));
    },
  });
  const tap = useTapGesture({
    onActivate: (event) => {
      'worklet';
      if (width.get() > 0) position.set(withSpring(clamp01(event.x / width.get()), { damping: 20, stiffness: 220 }));
    },
  });
  const gesture = useSimultaneousGestures(pan, tap);

  const beforeStyle = useAnimatedStyle(() => ({ width: position.get() * width.get() }));
  const handleStyle = useAnimatedStyle(() => ({ transform: [{ translateX: position.get() * width.get() - 22 }] }));

  const image = (uri: string) => <Image
    source={protectedImageSource(uri, session?.access_token)}
    style={{ width: frame.width, height: frame.height }}
    contentFit="contain"
    transition={150}
  />;

  const shareUri = angle === 'back' ? back : after;
  const comparing = angle === 'front' && Boolean(before && after);

  return <>
    <Stack.Screen options={{ title: t('Xem outfit') }}/>
    <HeaderInsetView style={{ flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: spacing.md }}>
      {back ? <SegmentedControl
        stretch
        options={[{ value: 'front', label: before ? t('Trước / Sau') : t('Góc trước') }, { value: 'back', label: t('Góc sau') }]}
        value={angle}
        onChange={setAngle}/> : null}
      {comparing
        ? <GestureDetector gesture={gesture}>
            <View
              accessibilityLabel={t('So sánh ảnh trước và sau. Kéo sang trái hoặc phải.')}
              style={{ flex: 1, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.groupedBackground }}
              onLayout={(event) => {
                const layout = event.nativeEvent.layout;
                width.set(layout.width);
                setFrame({ width: layout.width, height: layout.height });
              }}>
              {frame.width > 0 && <>
                {image(after)}
                <Animated.View style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, overflow: 'hidden' }, beforeStyle]}>
                  {image(before)}
                </Animated.View>
                <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, width: 44, alignItems: 'center', justifyContent: 'center' }, handleStyle]}>
                  <View style={{ position: 'absolute', top: 0, bottom: 0, width: 3, backgroundColor: colors.surface, boxShadow: '0 0 6px rgba(20, 26, 60, 0.35)' }}/>
                  <View style={{ width: 44, height: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: brand.primary, borderWidth: 3, borderColor: colors.surface }}>
                    <AppText style={{ color: colors.onBrand, fontWeight: '800', fontSize: 16 }}>‹›</AppText>
                  </View>
                </Animated.View>
                <Label text={t('Trước')} side="left"/>
                <Label text={t('Trước / Sau').split(' / ')[1] ?? ''} side="right"/>
              </>}
            </View>
          </GestureDetector>
        : shareUri
          ? <Image
              source={protectedImageSource(shareUri, session?.access_token)}
              accessibilityLabel={angle === 'back' ? t('Outfit · góc sau') : t('Outfit · góc trước')}
              style={{ flex: 1, borderRadius: radius.xl, backgroundColor: colors.groupedBackground }}
              contentFit="contain"
              transition={150}/>
          : <AppText variant="subhead" style={{ textAlign: 'center' }}>{t('Chưa có ảnh outfit.')}</AppText>}
      {comparing && <AppText variant="caption" style={{ textAlign: 'center' }}>{t('Kéo thanh giữa hoặc chạm vào ảnh để so sánh')}</AppText>}
      {shareUri ? <AppButton
        title={t('Chia sẻ')}
        icon="link"
        variant="secondary"
        onPress={() => router.push({ pathname: '/share-card', params: { uri: shareUri } })}/> : null}
    </HeaderInsetView>
  </>;
}

function Label({ text, side }: { text: string; side: 'left' | 'right' }) {
  const colors = useColors();
  return <View pointerEvents="none" style={{ position: 'absolute', top: spacing.sm, [side]: spacing.sm, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, backgroundColor: 'rgba(20, 26, 60, 0.7)' }}>
    <AppText variant="caption" style={{ color: colors.onBrand, fontWeight: '700' }}>{text}</AppText>
  </View>;
}
