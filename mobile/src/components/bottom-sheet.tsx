import { Image, type ImageProps } from 'expo-image';
import { createContext, use, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { KeyboardAvoidingView, Modal as NativeModal, Pressable, ScrollView, View, useWindowDimensions, type HostInstance } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components/app-text';
import { GuideScope } from '@/components/guide/guide-target';
import { radius, spacing, useColors } from '@/theme';
import { t } from '@/i18n';
import type { Rect } from '@/utils/measure-rect';

const OPEN_MS = 320;
const CLOSE_MS = 220;
/** Vuốt quá tỉ lệ chiều cao này (hoặc vuốt nhanh) thì đóng. */
const DISMISS_RATIO = 0.25;
const DISMISS_VELOCITY = 900;

/** Ảnh phóng ra từ thẻ vừa chạm tới chỗ của `HeroAnchor` trong tấm trượt, đóng lại thì thu về thẻ. */
export type SheetHero = { source: ImageProps['source']; from: Rect; /** Tỉ lệ ngang/dọc của ảnh. */ aspect: number };

type HeroState = { sheet: RefObject<HostInstance | null>; anchor: SharedValue<Rect | null>; scrollY: SharedValue<number>; progress: SharedValue<number>; active: boolean };
const HeroContext = createContext<HeroState | null>(null);

/**
 * Bọc ảnh thật trong tấm trượt: ẩn trong lúc ảnh bay đang chạy, rồi hiện đúng chỗ ảnh bay vừa đáp.
 * Nội dung bọc có thêm phần dưới ảnh (chấm chỉ góc...) thì truyền `image` để chỉ tính phần ảnh ở trên.
 */
export function HeroAnchor({ image, children }: { image?: { aspect: number; maxHeight: number }; children: ReactNode }) {
  const hero = use(HeroContext);
  const ref = useRef<HostInstance>(null);
  const progress = hero?.progress;
  const anchor = hero?.anchor;
  const active = Boolean(hero?.active);
  const style = useAnimatedStyle(() => ({ opacity: active && anchor?.get() && (progress?.get() ?? 1) < 1 ? 0 : 1 }));
  return <Animated.View style={style}>
    <View
      ref={ref}
      collapsable={false}
      onLayout={() => {
        const sheet = hero?.sheet.current;
        if (!sheet) return;
        ref.current?.measureLayout(sheet, (x, y, width, height) => hero.anchor.set({
          x,
          y: y + hero.scrollY.get(),
          width,
          height: image ? Math.min(height, width / image.aspect, image.maxHeight) : height,
        }));
      }}>
      {children}
    </View>
  </Animated.View>;
}

/**
 * Tấm trượt từ dưới lên: nền tối mờ dần (không trượt theo), tấm trượt lên mượt và
 * có thể kéo thanh nắm xuống để đóng. Khi `visible` chuyển false, tấm trượt chạy
 * hiệu ứng đóng rồi mới gỡ khỏi màn và gọi `onClosed`.
 */
export function BottomSheet({ visible, title, onClose, onClosed, children, dismissable = true, hero = null }: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onClosed?: () => void;
  children: ReactNode;
  dismissable?: boolean;
  hero?: SheetHero | null;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const progress = useSharedValue(0);
  const drag = useSharedValue(0);
  const sheetHeight = useSharedValue(windowHeight);
  const rootHeight = useSharedValue(windowHeight);
  const anchor = useSharedValue<Rect | null>(null);
  const scrollY = useSharedValue(0);
  const sheetRef = useRef<HostInstance>(null);
  const heroActive = Boolean(hero) && !reduceMotion;
  const canDismiss = useSharedValue(dismissable);
  useEffect(() => { canDismiss.set(dismissable); }, [dismissable, canDismiss]);

  const onClosedRef = useRef(onClosed);
  useEffect(() => { onClosedRef.current = onClosed; }, [onClosed]);
  const requestClose = () => { if (dismissable) onClose(); };

  useEffect(() => {
    if (!mounted) return;
    const finishClosing = () => {
      setMounted(false);
      onClosedRef.current?.();
    };
    if (visible) {
      drag.set(0);
      progress.set(withTiming(1, { duration: reduceMotion ? 0 : OPEN_MS, easing: Easing.out(Easing.cubic) }));
      return;
    }
    progress.set(withTiming(0, { duration: reduceMotion ? 0 : CLOSE_MS, easing: Easing.in(Easing.cubic) }, (finished) => {
      if (finished) scheduleOnRN(finishClosing);
    }));
  }, [visible, mounted, reduceMotion, progress, drag]);

  const pan = usePanGesture({
    activeOffsetY: [-12, 12],
    failOffsetX: [-24, 24],
    onUpdate: (event) => {
      'worklet';
      // Kéo lên quá vị trí mở thì có lực cản, kéo xuống thì đi theo tay.
      drag.set(event.translationY > 0 ? event.translationY : event.translationY * 0.15);
    },
    onDeactivate: (event) => {
      'worklet';
      const shouldClose = canDismiss.get() && (event.translationY > sheetHeight.get() * DISMISS_RATIO || event.velocityY > DISMISS_VELOCITY);
      if (shouldClose) scheduleOnRN(onClose);
      else drag.set(withSpring(0, { damping: 20, stiffness: 260 }));
    },
  });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));
  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: (1 - progress.get()) * sheetHeight.get() + drag.get() }],
  }));

  return (
    <Modal visible={mounted} onRequestClose={requestClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <GuideScope>
        <KeyboardAvoidingView behavior="padding" onLayout={(event) => rootHeight.set(event.nativeEvent.layout.height)} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Animated.View style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(20, 26, 60, 0.45)' }, backdropStyle]}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Đóng')} onPress={requestClose} style={{ flex: 1 }}/>
          </Animated.View>
          <Animated.View
            ref={sheetRef}
            accessibilityViewIsModal
            onLayout={(event) => sheetHeight.set(event.nativeEvent.layout.height)}
            style={[{ maxHeight: '90%', borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.background, paddingBottom: insets.bottom + spacing.md, boxShadow: '0 -8px 30px rgba(20, 26, 60, 0.12)' }, sheetStyle]}>
            <GestureDetector gesture={pan}>
              <View>
                <View style={{ alignItems: 'center', paddingTop: spacing.sm, paddingBottom: spacing.xs }}>
                  <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: colors.separator }}/>
                </View>
                <AppText accessibilityRole="header" variant="headline" style={{ fontSize: 19, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.sm }}>{title}</AppText>
              </View>
            </GestureDetector>
            <ScrollView keyboardShouldPersistTaps="handled" scrollEventThrottle={16} onScroll={(event) => scrollY.set(event.nativeEvent.contentOffset.y)} contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.sm, gap: spacing.md }}>
              <HeroContext value={{ sheet: sheetRef, anchor, scrollY, progress, active: heroActive }}>{children}</HeroContext>
            </ScrollView>
          </Animated.View>
          {hero && heroActive && <HeroFlight hero={hero} anchor={anchor} progress={progress} drag={drag} scrollY={scrollY} sheetHeight={sheetHeight} rootHeight={rootHeight}/>}
        </KeyboardAvoidingView>
        </GuideScope>
      </GestureHandlerRootView>
    </Modal>
  );
}

function HeroFlight({ hero, anchor, progress, drag, scrollY, sheetHeight, rootHeight }: {
  hero: SheetHero;
  anchor: SharedValue<Rect | null>;
  progress: SharedValue<number>;
  drag: SharedValue<number>;
  scrollY: SharedValue<number>;
  sheetHeight: SharedValue<number>;
  rootHeight: SharedValue<number>;
}) {
  const { from, aspect } = hero;
  const fromWidth = Math.min(from.width, from.height * aspect);
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    const to = anchor.get();
    if (!to || p <= 0 || p >= 1) return { opacity: 0 };
    const toWidth = Math.min(to.width, to.height * aspect);
    // Đích tính theo vị trí nghỉ của tấm trượt, không theo tấm đang chạy, để đường bay đi thẳng.
    const toX = to.x + to.width / 2;
    const toY = rootHeight.get() - sheetHeight.get() + drag.get() + to.y - scrollY.get() + to.height / 2;
    const width = fromWidth + (toWidth - fromWidth) * p;
    const x = from.x + from.width / 2 + (toX - from.x - from.width / 2) * p;
    const y = from.y + from.height / 2 + (toY - from.y - from.height / 2) * p;
    return {
      opacity: 1,
      width: toWidth,
      height: toWidth / aspect,
      transform: [{ translateX: x - toWidth / 2 }, { translateY: y - toWidth / aspect / 2 }, { scale: width / toWidth }],
    };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, borderRadius: radius.lg, overflow: 'hidden' }, style]}>
    <Image source={hero.source} style={{ flex: 1 }} contentFit="contain" transition={0}/>
  </Animated.View>;
}

function Modal({ visible, onRequestClose, children }: { visible: boolean; onRequestClose: () => void; children: ReactNode }) {
  // Modal gốc chỉ để có lớp phủ toàn màn; hiệu ứng do Reanimated đảm nhiệm.
  return <NativeModal visible={visible} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={onRequestClose}>{children}</NativeModal>;
}
