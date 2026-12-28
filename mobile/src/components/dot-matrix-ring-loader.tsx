import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';

import { radius } from '@/theme';
import { buildDotMatrixGrid, MATRIX_COLS } from '../../../src/shared/dot-matrix-loader';
import { t } from '@/i18n';

type DotMatrixRingLoaderProps = {
  /** Lúc bắt đầu tạo ảnh (ms), để mở lại màn vẫn đếm tiếp. */
  startedAt: number;
  accessibilityLabel?: string;
};

const RING_SIZE = 188;
const CENTER = RING_SIZE / 2;
const RADIUS = 76;
const RING_DOTS = 48;

const progressSince = (startedAt: number) => {
  const elapsedSec = Math.max(0, (Date.now() - startedAt) / 1000);
  return Math.min(95, Math.max(1, 1 + 94 * (1 - Math.exp(-elapsedSec / 16))));
};

/**
 * Khung loading vòng chấm phát sáng + ma trận điểm ở giữa cho Mobile, mô phỏng hiệu ứng Cairn.
 */
export function DotMatrixRingLoader({ startedAt, accessibilityLabel = t('Đang tạo outfit') }: DotMatrixRingLoaderProps) {
  const [progress, setProgress] = useState(() => progressSince(startedAt));

  useEffect(() => {
    const timer = setInterval(() => setProgress(progressSince(startedAt)), 80);
    return () => clearInterval(timer);
  }, [startedAt]);

  const percent = Math.round(progress);
  const matrix = useMemo(() => buildDotMatrixGrid(percent, false), [percent]);

  const dots = useMemo(() => {
    return Array.from({ length: RING_DOTS }, (_, i) => {
      const frac = i / RING_DOTS;
      const rad = ((-90 + frac * 360) * Math.PI) / 180;
      return {
        i,
        frac,
        left: CENTER + Math.cos(rad) * RADIUS,
        top: CENTER + Math.sin(rad) * RADIUS,
      };
    });
  }, []);

  const headAngleRad = ((-90 + (progress / 100) * 360) * Math.PI) / 180;
  const headLeft = CENTER + Math.cos(headAngleRad) * RADIUS;
  const headTop = CENTER + Math.sin(headAngleRad) * RADIUS;

  return (
    <Animated.View
      entering={FadeIn.duration(220)}
      exiting={FadeOut.duration(240)}
      accessibilityRole="progressbar"
      accessibilityLabel={`${accessibilityLabel}: ${percent}%`}
      style={styles.overlay}
    >
      <LinearGradient
        colors={['rgba(128, 138, 152, 0.88)', 'rgba(164, 162, 156, 0.88)', 'rgba(201, 182, 164, 0.88)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.ringWrap}>
        {dots.map((dot) => {
          const lit = dot.frac * 100 <= progress;
          const size = lit ? 4.5 : 3.5;
          return (
            <View
              key={dot.i}
              style={[
                styles.ringDot,
                {
                  width: size,
                  height: size,
                  borderRadius: size / 2,
                  left: dot.left - size / 2,
                  top: dot.top - size / 2,
                  backgroundColor: lit ? '#FFFFFF' : 'rgba(255, 255, 255, 0.34)',
                  shadowOpacity: lit ? 0.9 : 0,
                },
              ]}
            />
          );
        })}

        <View
          style={[
            styles.headGlow,
            {
              left: headLeft - 12,
              top: headTop - 12,
            },
          ]}
        />
        <View
          style={[
            styles.headCore,
            {
              left: headLeft - 4,
              top: headTop - 4,
            },
          ]}
        />

        <View style={styles.matrixGrid}>
          {matrix.map((row, rIdx) => (
            <View key={rIdx} style={styles.matrixRow}>
              {row.map((lit, cIdx) => (
                <View
                  key={`${rIdx}-${cIdx}`}
                  style={[
                    styles.matrixCell,
                    lit ? styles.matrixCellLit : styles.matrixCellDim,
                  ]}
                />
              ))}
            </View>
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: radius.xl,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringDot: {
    position: 'absolute',
    shadowColor: '#FFFFFF',
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
  },
  headGlow: {
    position: 'absolute',
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 248, 224, 0.32)',
  },
  headCore: {
    position: 'absolute',
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOpacity: 1,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  matrixGrid: {
    gap: 2.5,
  },
  matrixRow: {
    flexDirection: 'row',
    gap: 2.5,
    width: MATRIX_COLS * 4.5 + (MATRIX_COLS - 1) * 2.5,
  },
  matrixCell: {
    width: 4.5,
    height: 4.5,
    borderRadius: 1.5,
  },
  matrixCellLit: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.95,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  matrixCellDim: {
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
});
