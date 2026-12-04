import type { ReactNode } from 'react';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';

import { useChrome } from '@/providers/chrome-provider';

/**
 * Bọc header của màn: khi cuộn xuống thì thu chiều cao về 0 và trượt lên, cuộn lên thì trượt ra.
 * Chiều cao thật được đo ở lần hiển thị đầu nên header đổi nội dung vẫn đúng.
 */
export function CollapsingHeader({ children }: { children: ReactNode }) {
  const chrome = useChrome();
  const measured = useSharedValue(0);
  const outer = useAnimatedStyle(() => {
    const progress = chrome ? chrome.hidden.get() : 0;
    if (measured.get() === 0) return {};
    return { height: measured.get() * (1 - progress), opacity: 1 - progress, overflow: 'hidden' };
  });
  const inner = useAnimatedStyle(() => {
    const progress = chrome ? chrome.hidden.get() : 0;
    return { transform: [{ translateY: -measured.get() * progress * 0.6 }] };
  });
  return (
    <Animated.View style={outer}>
      <Animated.View style={inner} onLayout={(event) => measured.set(event.nativeEvent.layout.height)}>
        {children}
      </Animated.View>
    </Animated.View>
  );
}
