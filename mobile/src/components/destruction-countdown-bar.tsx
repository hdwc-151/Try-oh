import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AppIcon } from '@/components/icon';
import { AppText } from '@/components/app-text';
import { radius, spacing, useColors, type Palette } from '@/theme';
import { t } from '@/i18n';

type DestructionCountdownBarProps = {
  open: boolean;
  durationSeconds?: number;
  onCancel: () => void;
  onComplete: () => void;
};

type EmberSpec = {
  id: number;
  yOffset: number;
  size: number;
  dx: number;
  dy: number;
  duration: number;
  delay: number;
  isEmber: boolean;
};

const BAR_HEIGHT = 54;
const CHAR_WIDTH = 44;

const EMBER_SPECS: readonly EmberSpec[] = [
  { id: 0, yOffset: 8, size: 4, dx: 38, dy: -22, duration: 950, delay: 0, isEmber: true },
  { id: 1, yOffset: 18, size: 5, dx: 46, dy: -12, duration: 1100, delay: 140, isEmber: false },
  { id: 2, yOffset: 28, size: 3.5, dx: 34, dy: -28, duration: 880, delay: 280, isEmber: true },
  { id: 3, yOffset: 38, size: 5.5, dx: 52, dy: -8, duration: 1200, delay: 90, isEmber: false },
  { id: 4, yOffset: 14, size: 4.5, dx: 42, dy: -32, duration: 1020, delay: 420, isEmber: false },
  { id: 5, yOffset: 34, size: 3, dx: 30, dy: -18, duration: 840, delay: 560, isEmber: true },
  { id: 6, yOffset: 24, size: 5, dx: 48, dy: -26, duration: 1150, delay: 700, isEmber: false },
];

function triggerHaptic(kind: 'start' | 'tick' | 'done') {
  if (Platform.OS === 'web') return;
  if (kind === 'done') {
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    return;
  }
  const style = kind === 'start' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light;
  void Haptics.impactAsync(style).catch(() => undefined);
}

/**
 * Thanh tiến trình tự hủy nằm chính giữa màn hình với hiệu ứng cháy lan:
 * - Mặt lửa bùng nhấp nhô chạy từ phải sang trái
 * - Vùng than cháy xém phía sau lửa với vệt hắt cam
 * - Hạt tàn tro và tia lửa bay chéo lên từ mép cháy
 */
export function DestructionCountdownBar({
  open,
  durationSeconds = 10,
  onCancel,
  onComplete,
}: DestructionCountdownBarProps) {
  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onCancel}
    >
      {open ? (
        <DestructionCountdownContent
          durationSeconds={durationSeconds}
          onCancel={onCancel}
          onComplete={onComplete}
        />
      ) : null}
    </Modal>
  );
}

function DestructionCountdownContent({
  durationSeconds,
  onCancel,
  onComplete,
}: Omit<DestructionCountdownBarProps, 'open'> & { durationSeconds: number }) {
  const styles = useStyles();
  const colors = useColors();
  const { width: screenWidth } = useWindowDimensions();
  const barWidth = Math.min(360, Math.max(240, screenWidth - 48));
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds);

  const progress = useSharedValue(0);
  const flicker = useSharedValue(1);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    completedRef.current = false;
    triggerHaptic('start');

    progress.value = 0;
    progress.value = withTiming(1, {
      duration: durationSeconds * 1000,
      easing: Easing.linear,
    });

    flicker.value = withRepeat(
      withSequence(
        withTiming(1.16, { duration: 110, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.86, { duration: 95, easing: Easing.inOut(Easing.quad) }),
        withTiming(1.08, { duration: 130, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.92, { duration: 105, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      true,
    );

    const startedAt = Date.now();
    const totalMs = durationSeconds * 1000;
    let lastSecond = durationSeconds;

    const timer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const remaining = Math.max(0, Math.ceil((totalMs - elapsed) / 1000));
      if (remaining !== lastSecond) {
        lastSecond = remaining;
        setSecondsLeft(remaining);
        if (remaining > 0) triggerHaptic('tick');
      }
      if (elapsed >= totalMs && !completedRef.current) {
        completedRef.current = true;
        clearInterval(timer);
        triggerHaptic('done');
        onCompleteRef.current();
      }
    }, 100);

    return () => {
      clearInterval(timer);
      cancelAnimation(progress);
      cancelAnimation(flicker);
    };
  }, [durationSeconds, progress, flicker]);

  const unburnedStyle = useAnimatedStyle(() => {
    const remainingWidth = Math.max(0, barWidth * (1 - progress.value));
    return { width: remainingWidth };
  }, [barWidth]);

  const charredStyle = useAnimatedStyle(() => {
    const flameX = barWidth * (1 - progress.value);
    const charW = Math.min(CHAR_WIDTH, Math.max(0, barWidth - flameX));
    return {
      left: flameX,
      width: charW,
      opacity: progress.value > 0.008 && progress.value < 0.996 ? 1 : 0,
    };
  }, [barWidth]);

  const flameFrontStyle = useAnimatedStyle(() => {
    const flameX = barWidth * (1 - progress.value);
    const visible = progress.value > 0.005 && progress.value < 0.996 ? 1 : 0;
    return {
      transform: [
        { translateX: flameX - 18 },
        { scaleY: flicker.value },
        { scaleX: 0.94 + (flicker.value - 1) * 0.4 },
      ],
      opacity: visible,
    };
  }, [barWidth]);

  const emberEmitterStyle = useAnimatedStyle(() => {
    const flameX = barWidth * (1 - progress.value);
    const charEdgeX = Math.min(barWidth, flameX + CHAR_WIDTH * 0.72);
    const visible = progress.value > 0.01 && progress.value < 0.992 ? 1 : 0;
    return {
      transform: [{ translateX: charEdgeX }],
      opacity: visible,
    };
  }, [barWidth]);

  return (
      <View style={styles.backdrop} accessibilityViewIsModal>
        <View style={styles.centerColumn}>
          <View style={[styles.stage, { width: barWidth }]}>
            {/* Thanh chưa cháy (bên trái mặt lửa) */}
            <Animated.View style={[styles.unburnedClip, unburnedStyle]}>
              <View style={[styles.unburnedBar, { width: barWidth }]}>
                <AppText variant="headline" style={styles.countdownText}>{t('Tự hủy tài khoản sau')}{' '}{secondsLeft}s
                </AppText>
                <LinearGradient
                  colors={['transparent', 'rgba(42, 34, 32, 0.55)', 'rgba(255, 115, 35, 0.65)']}
                  start={{ x: 0, y: 0.5 }}
                  end={{ x: 1, y: 0.5 }}
                  style={styles.sootEdge}
                />
              </View>
            </Animated.View>

            {/* Vùng than cháy xém phía sau mặt lửa */}
            <Animated.View style={[styles.charredZone, charredStyle]}>
              <LinearGradient
                colors={['#2B1C16', '#25242B', 'rgba(37, 36, 43, 0.6)']}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.emberVeinTop} />
              <View style={styles.emberVeinBottom} />
            </Animated.View>

            {/* Mặt lửa bùng chạy dọc theo thanh */}
            <Animated.View pointerEvents="none" style={[styles.flameAnchor, flameFrontStyle]}>
              <LinearGradient
                colors={['rgba(255, 70, 15, 0)', 'rgba(255, 120, 30, 0.42)', 'rgba(255, 70, 15, 0)']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.flameHalo}
              />
              <LinearGradient
                colors={['rgba(255, 210, 80, 0)', '#FF9A2E', '#FF521B']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.flameTongueTall}
              />
              <LinearGradient
                colors={['rgba(255, 240, 160, 0.1)', '#FFC44D', '#FF6A1A', 'rgba(255, 65, 15, 0.3)']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.flameCore}
              />
              <LinearGradient
                colors={['#FFF6CC', '#FFD166', '#FF8826']}
                start={{ x: 0.5, y: 0 }}
                end={{ x: 0.5, y: 1 }}
                style={styles.flameHotStrip}
              />
            </Animated.View>

            {/* Tàn tro & tia lửa bay sang phải */}
            <Animated.View pointerEvents="none" style={[styles.emberEmitter, emberEmitterStyle]}>
              {EMBER_SPECS.map((spec) => (
                <EmberParticle key={spec.id} spec={spec} />
              ))}
            </Animated.View>
          </View>

          <Pressable
            onPress={onCancel}
            accessibilityRole="button"
            accessibilityLabel={t('Hủy yêu cầu xóa tài khoản')}
            style={({ pressed }) => [styles.cancelButton, pressed && styles.cancelButtonPressed]}
          >
            <AppIcon name="close" size={16} color={colors.label} />
            <AppText variant="subhead" style={styles.cancelText}>{t('Hủy yêu cầu')}</AppText>
          </Pressable>
        </View>
      </View>
  );
}

function EmberParticle({ spec }: { spec: EmberSpec }) {
  const styles = useStyles();
  const drift = useSharedValue(0);

  useEffect(() => {
    drift.value = withDelay(
      spec.delay,
      withRepeat(withTiming(1, { duration: spec.duration, easing: Easing.out(Easing.quad) }), -1, false),
    );
    return () => {
      cancelAnimation(drift);
    };
  }, [drift, spec.delay, spec.duration]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: (1 - drift.value) * 0.9,
    transform: [
      { translateX: drift.value * spec.dx },
      { translateY: drift.value * spec.dy },
      { rotate: `${drift.value * 110}deg` },
      { scale: 1 - drift.value * 0.45 },
    ],
  }));

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          top: spec.yOffset,
          width: spec.size,
          height: spec.size,
          borderRadius: spec.isEmber ? spec.size / 2 : 1.5,
          backgroundColor: spec.isEmber ? '#FFA537' : '#26242A',
        },
        animStyle,
      ]}
    />
  );
}

const createStyles = (colors: Palette) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.56)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
  },
  centerColumn: {
    alignItems: 'center',
    gap: spacing.lg,
  },
  stage: {
    height: BAR_HEIGHT,
    position: 'relative',
    overflow: 'visible',
  },
  unburnedClip: {
    position: 'absolute',
    left: 0,
    top: 0,
    height: BAR_HEIGHT,
    overflow: 'hidden',
    borderTopLeftRadius: radius.md,
    borderBottomLeftRadius: radius.md,
  },
  unburnedBar: {
    height: BAR_HEIGHT,
    backgroundColor: '#161824',
    borderRadius: radius.md,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
  },
  countdownText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  sootEdge: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 36,
  },
  charredZone: {
    position: 'absolute',
    top: 1,
    height: BAR_HEIGHT - 2,
    borderTopRightRadius: radius.sm,
    borderBottomRightRadius: radius.sm,
    borderRightWidth: 1.5,
    borderRightColor: 'rgba(255, 150, 70, 0.65)',
    overflow: 'hidden',
  },
  emberVeinTop: {
    position: 'absolute',
    top: 14,
    left: 4,
    right: 6,
    height: 1.5,
    backgroundColor: 'rgba(255, 130, 45, 0.55)',
    transform: [{ rotate: '-6deg' }],
  },
  emberVeinBottom: {
    position: 'absolute',
    bottom: 13,
    left: 6,
    right: 4,
    height: 1.5,
    backgroundColor: 'rgba(235, 82, 22, 0.5)',
    transform: [{ rotate: '8deg' }],
  },
  flameAnchor: {
    position: 'absolute',
    top: -32,
    left: 0,
    width: 36,
    height: BAR_HEIGHT + 36,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  flameHalo: {
    position: 'absolute',
    width: 56,
    height: BAR_HEIGHT + 44,
    borderRadius: 28,
  },
  flameTongueTall: {
    position: 'absolute',
    top: 0,
    width: 18,
    height: 44,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
    opacity: 0.85,
  },
  flameCore: {
    width: 24,
    height: BAR_HEIGHT + 12,
    borderRadius: 12,
  },
  flameHotStrip: {
    position: 'absolute',
    bottom: 6,
    width: 10,
    height: BAR_HEIGHT - 8,
    borderRadius: 5,
  },
  emberEmitter: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: BAR_HEIGHT,
  },
  particle: {
    position: 'absolute',
    left: 0,
  },
  cancelButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.separator,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 6,
  },
  cancelButtonPressed: {
    opacity: 0.85,
    transform: [{ scale: 0.96 }],
  },
  cancelText: {
    color: colors.label,
    fontWeight: '700',
  },
});

function useStyles() {
  const colors = useColors();
  return useMemo(() => createStyles(colors), [colors]);
};
