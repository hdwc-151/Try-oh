import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { haptic } from '@/services/haptics';
import { useBrandColors } from '@/theme';

const BURST_MS = 850;
const SPARKS = 14;

/**
 * Khoảnh khắc có kết quả: mỗi lần `trigger` tăng thì nội dung nảy lên một nhịp kèm vài hạt sáng toả ra.
 * `trigger` = 0 là không chạy. Bật "Giảm chuyển động" thì chỉ còn rung nhẹ.
 */
export function Celebrate({ trigger, reach = 90, delay = 0, style, children }: {
  trigger: number;
  /** Hạt bay xa bao nhiêu tính từ tâm. */
  reach?: number;
  delay?: number;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const [finished, setFinished] = useState(0);

  useEffect(() => {
    if (!trigger) return;
    const timer = setTimeout(haptic.light, delay);
    if (!reduceMotion) scale.set(withDelay(delay, withSequence(withTiming(1.05, { duration: 140 }), withSpring(1, { damping: 9, stiffness: 180 }))));
    return () => clearTimeout(timer);
  }, [trigger, delay, reduceMotion, scale]);

  const popStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <View style={style}>
    <Animated.View style={popStyle}>{children}</Animated.View>
    {trigger > finished && !reduceMotion && <Burst key={trigger} reach={reach} delay={delay} onDone={() => setFinished(trigger)}/>}
  </View>;
}

/** Một chùm hạt: chạy đúng một lần rồi gọi `onDone` để được gỡ khỏi màn. */
function Burst({ reach, delay, onDone }: { reach: number; delay: number; onDone: () => void }) {
  const progress = useSharedValue(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    const finish = () => onDoneRef.current();
    progress.set(withDelay(delay, withTiming(1, { duration: BURST_MS, easing: Easing.out(Easing.cubic) }, (done) => { if (done) scheduleOnRN(finish); })));
  }, [progress, delay]);
  return <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>
    {Array.from({ length: SPARKS }, (_, index) => <Spark key={index} index={index} reach={reach} progress={progress}/>)}
  </View>;
}

function Spark({ index, reach, progress }: { index: number; reach: number; progress: SharedValue<number> }) {
  const brand = useBrandColors();
  const angle = (index / SPARKS) * Math.PI * 2 + (index % 2) * 0.2;
  const distance = reach * (index % 3 === 0 ? 1 : index % 3 === 1 ? 0.78 : 0.6);
  const size = index % 3 === 0 ? 8 : 6;
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: interpolate(p, [0, 0.05, 0.6, 1], [0, 1, 1, 0]),
      transform: [
        { translateX: Math.cos(angle) * distance * p },
        // Rơi nhẹ ở cuối đường bay.
        { translateY: Math.sin(angle) * distance * p + 18 * p * p },
        { rotate: `${45 + p * 120}deg` },
        { scale: interpolate(p, [0, 0.3, 1], [0.4, 1, 0.3]) },
      ],
    };
  });
  return <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: 2, backgroundColor: [brand.sparkle, brand.primary, brand.accent][index % 3] }, style]}/>;
}
