import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { useAuth } from '@/providers/auth-provider';
import { protectedImageSource } from '@/services/api-client';
import { radius } from '@/theme';

const SWEEP_MS = 1100;

/**
 * Hiệu ứng "thay đồ" khi ảnh mới ra: ảnh cũ phủ lên trên rồi bị một vệt sáng quét từ trên xuống,
 * để lộ dần outfit mới phía dưới. Đặt đè lên ảnh mới (position absolute).
 */
export function RevealOverlay({ from, onDone }: { from: string; onDone: () => void }) {
  const { session } = useAuth();
  const reduceMotion = useReducedMotion();
  const [height, setHeight] = useState(0);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (!height) return;
    if (reduceMotion) {
      progress.set(withTiming(1, { duration: 250 }, (finished) => { if (finished) scheduleOnRN(onDone); }));
      return;
    }
    progress.set(withTiming(1, { duration: SWEEP_MS, easing: Easing.inOut(Easing.cubic) }, (finished) => {
      if (finished) scheduleOnRN(onDone);
    }));
  }, [height, onDone, progress, reduceMotion]);

  // Phần ảnh cũ còn lại: từ vệt sáng xuống đáy.
  const coverStyle = useAnimatedStyle(() => ({ top: progress.get() * height }));
  // Ảnh cũ bên trong dịch ngược lại để giữ nguyên vị trí khi khung co lại.
  const innerStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -progress.get() * height }] }));
  const lineStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: progress.get() * height - 24 }],
    opacity: progress.get() >= 1 ? 0 : 1,
  }));

  return <View
    pointerEvents="none"
    onLayout={(event) => setHeight(event.nativeEvent.layout.height)}
    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.xl, overflow: 'hidden' }}>
    {height > 0 && <>
      <Animated.View style={[{ position: 'absolute', left: 0, right: 0, bottom: 0, overflow: 'hidden' }, coverStyle]}>
        <Animated.View style={[{ height }, innerStyle]}>
          <Image source={protectedImageSource(from, session?.access_token)} style={{ width: '100%', height: '100%' }} contentFit="cover"/>
        </Animated.View>
      </Animated.View>
      {!reduceMotion && <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: 48 }, lineStyle]}>
        <LinearGradient
          colors={['rgba(255,255,255,0)', 'rgba(255,255,255,0.95)', 'rgba(239,234,255,0)']}
          locations={[0, 0.5, 1]}
          style={{ flex: 1 }}
        />
      </Animated.View>}
    </>}
  </View>;
}
