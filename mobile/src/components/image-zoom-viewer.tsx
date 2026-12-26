import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Pressable, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { spacing, useColors } from '@/theme';
import { t } from '@/i18n';

const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.5;
/** Ở mức thu phóng gốc, kéo dọc quá khoảng này thì đóng trình xem. */
const DISMISS_DISTANCE = 120;
const SPRING = { damping: 22, stiffness: 220 };

const clamp = (value: number, min: number, max: number) => {
  'worklet';
  return Math.min(Math.max(value, min), max);
};

/**
 * Trình xem ảnh: chụm để phóng to (cả iOS lẫn Android — ScrollView zoom chỉ chạy trên iOS),
 * chạm đúp để phóng/thu, kéo khi đang phóng để di chuyển, kéo dọc ở mức gốc để đóng.
 */
/**
 * Ảnh phóng to được: chụm để phóng (cả iOS lẫn Android), chạm đúp để phóng/thu, kéo khi đang phóng để di chuyển,
 * kéo dọc ở mức gốc để đóng. Dùng trong route /image-viewer và trong ImageViewerModal (bên trên bottom sheet).
 */
export function ZoomableImage({ uri, title, onClose, backgroundColor: backgroundColorProp }: { uri: string; title: string; onClose: () => void; backgroundColor?: string }) {
  const colors = useColors();
  const backgroundColor = backgroundColorProp ?? colors.background;
  const { session } = useAuth();
  const [frame, setFrame] = useState({ width: 0, height: 0 });
  const close = () => onClose();

  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const frameWidth = useSharedValue(0);
  const frameHeight = useSharedValue(0);

  const reset = () => {
    'worklet';
    scale.set(withSpring(1, SPRING));
    translateX.set(withSpring(0, SPRING));
    translateY.set(withSpring(0, SPRING));
    savedScale.set(1);
    savedX.set(0);
    savedY.set(0);
  };

  const pinch = usePinchGesture({
    onUpdate: (event) => {
      'worklet';
      scale.set(clamp(savedScale.get() * event.scale, 0.8, MAX_SCALE));
    },
    onDeactivate: () => {
      'worklet';
      if (scale.get() <= 1) { reset(); return; }
      savedScale.set(scale.get());
      const maxX = (frameWidth.get() * (scale.get() - 1)) / 2;
      const maxY = (frameHeight.get() * (scale.get() - 1)) / 2;
      translateX.set(withSpring(clamp(translateX.get(), -maxX, maxX), SPRING));
      translateY.set(withSpring(clamp(translateY.get(), -maxY, maxY), SPRING));
      savedX.set(clamp(translateX.get(), -maxX, maxX));
      savedY.set(clamp(translateY.get(), -maxY, maxY));
    },
  });

  const pan = usePanGesture({
    averageTouches: true,
    onUpdate: (event) => {
      'worklet';
      if (savedScale.get() <= 1) {
        // Chưa phóng: chỉ cho kéo dọc để đóng.
        translateY.set(event.translationY);
        return;
      }
      const maxX = (frameWidth.get() * (scale.get() - 1)) / 2;
      const maxY = (frameHeight.get() * (scale.get() - 1)) / 2;
      translateX.set(clamp(savedX.get() + event.translationX, -maxX, maxX));
      translateY.set(clamp(savedY.get() + event.translationY, -maxY, maxY));
    },
    onDeactivate: (event) => {
      'worklet';
      if (savedScale.get() <= 1) {
        if (Math.abs(event.translationY) > DISMISS_DISTANCE || Math.abs(event.velocityY) > 1200) {
          translateY.set(withTiming(Math.sign(event.translationY || 1) * frameHeight.get(), { duration: 180 }));
          scheduleOnRN(close);
        } else {
          translateY.set(withSpring(0, SPRING));
        }
        return;
      }
      savedX.set(translateX.get());
      savedY.set(translateY.get());
    },
  });

  const doubleTap = useTapGesture({
    numberOfTaps: 2,
    onActivate: (event) => {
      'worklet';
      if (savedScale.get() > 1) { reset(); return; }
      // Phóng quanh điểm chạm thay vì luôn quanh tâm ảnh.
      const maxX = (frameWidth.get() * (DOUBLE_TAP_SCALE - 1)) / 2;
      const maxY = (frameHeight.get() * (DOUBLE_TAP_SCALE - 1)) / 2;
      const nextX = clamp((frameWidth.get() / 2 - event.x) * (DOUBLE_TAP_SCALE - 1), -maxX, maxX);
      const nextY = clamp((frameHeight.get() / 2 - event.y) * (DOUBLE_TAP_SCALE - 1), -maxY, maxY);
      scale.set(withSpring(DOUBLE_TAP_SCALE, SPRING));
      translateX.set(withSpring(nextX, SPRING));
      translateY.set(withSpring(nextY, SPRING));
      savedScale.set(DOUBLE_TAP_SCALE);
      savedX.set(nextX);
      savedY.set(nextY);
    },
  });

  const gesture = useSimultaneousGestures(pinch, pan, doubleTap);

  const imageStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }, { translateY: translateY.get() }, { scale: scale.get() }],
  }));
  const backdropStyle = useAnimatedStyle(() => {
    const dragging = savedScale.get() <= 1 && frameHeight.get() > 0;
    return { opacity: dragging ? 1 - Math.min(Math.abs(translateY.get()) / (frameHeight.get() * 0.8), 0.6) : 1 };
  });

  if (!uri) return <AppText variant="subhead" style={{ padding: spacing.lg, textAlign: 'center' }}>{t('Không tìm thấy ảnh.')}</AppText>;
  return (
    <View
      style={{ flex: 1, overflow: 'hidden', backgroundColor }}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        frameWidth.set(width);
        frameHeight.set(height);
        setFrame({ width, height });
      }}>
      <GestureDetector gesture={gesture}>
        <Animated.View style={[{ flex: 1 }, backdropStyle]}>
          <Animated.View style={[{ width: frame.width, height: frame.height }, imageStyle]}>
            <Image
              accessibilityLabel={title}
              accessibilityHint={t('Chụm hoặc chạm đúp để phóng to')}
              source={protectedImageSource(uri, session?.access_token)}
              style={{ width: '100%', height: '100%' }}
              contentFit="contain"
              transition={200}
            />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

/** Trình xem ảnh toàn màn hình mở bằng Modal, dùng được bên trên một bottom sheet (cũng là Modal). */
export function ImageViewerModal({ uri, title = t('Xem ảnh'), onClose }: { uri: string | null; title?: string; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return <Modal visible={Boolean(uri)} animationType="fade" statusBarTranslucent navigationBarTranslucent onRequestClose={onClose}>
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: '#000' }}>
      {uri ? <ZoomableImage uri={uri} title={title} onClose={onClose} backgroundColor="#000"/> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Đóng')}
        hitSlop={8}
        onPress={onClose}
        style={{ position: 'absolute', top: insets.top + spacing.sm, right: spacing.md, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.16)' }}>
        <AppIcon name="close" size={22} color="#FFFFFF"/>
      </Pressable>
    </GestureHandlerRootView>
  </Modal>;
}
