import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { View, useWindowDimensions, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { radius, spacing, useColors, useResolvedScheme } from '@/theme';

const SHIMMER_MS = 1300;

/** Khối giữ chỗ trong lúc tải: một vệt sáng mờ quét ngang qua (chỉ animate transform nên rất nhẹ). */
export function SkeletonBlock({ width = '100%', height = 16, rounded = radius.md, style }: {
  width?: DimensionValue;
  height?: DimensionValue;
  rounded?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const scheme = useResolvedScheme();
  const reduceMotion = useReducedMotion();
  const [boxWidth, setBoxWidth] = useState(0);
  const sweep = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion || !boxWidth) return;
    sweep.set(0);
    sweep.set(withRepeat(withTiming(1, { duration: SHIMMER_MS, easing: Easing.inOut(Easing.quad) }), -1, false));
    return () => cancelAnimation(sweep);
  }, [sweep, reduceMotion, boxWidth]);
  const band = useAnimatedStyle(() => ({ transform: [{ translateX: -boxWidth + sweep.get() * boxWidth * 2 }] }));
  return <View
    onLayout={(event) => setBoxWidth(event.nativeEvent.layout.width)}
    style={[{ width, height, borderRadius: rounded, borderCurve: 'continuous', backgroundColor: colors.separator, overflow: 'hidden' }, style]}>
    {!reduceMotion && boxWidth > 0 && <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, bottom: 0, left: 0, width: boxWidth }, band]}>
      <LinearGradient
        colors={['rgba(255,255,255,0)', `rgba(255,255,255,${scheme === 'dark' ? 0.08 : 0.65})`, 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={{ flex: 1 }}
      />
    </Animated.View>}
  </View>;
}

function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const colors = useColors();
  return <View style={[{ gap: spacing.sm, padding: spacing.sm, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }, style]}>{children}</View>;
}

/** Bố cục giữ chỗ cho lưới thẻ (tủ đồ, outfit). */
export function GridSkeleton({ count = 6 }: { count?: number }) {
  const { width } = useWindowDimensions();
  const columns = width >= 700 ? 3 : 2;
  const itemWidth = Math.floor((width - spacing.md * 2 - spacing.md * (columns - 1)) / columns);
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
    {Array.from({ length: count }, (_, index) => <Card key={index} style={{ width: itemWidth }}>
      <SkeletonBlock height={itemWidth - spacing.sm * 2} rounded={radius.lg}/>
      <SkeletonBlock width="70%" height={14}/>
      <SkeletonBlock width="40%" height={10}/>
    </Card>)}
  </View>;
}

/** Bố cục giữ chỗ cho danh sách hàng (bạn bè, cài đặt). */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return <Card style={{ padding: spacing.md }}>
    <SkeletonBlock width="45%" height={18}/>
    {Array.from({ length: rows }, (_, index) => <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm }}>
      <SkeletonBlock width={48} height={48} rounded={24}/>
      <View style={{ flex: 1, gap: spacing.xs }}>
        <SkeletonBlock width="60%" height={14}/>
        <SkeletonBlock width="35%" height={10}/>
      </View>
    </View>)}
  </Card>;
}
