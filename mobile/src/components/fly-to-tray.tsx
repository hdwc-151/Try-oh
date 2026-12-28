import { Image, type ImageProps } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { View, useWindowDimensions, type HostInstance } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { measureRect, type Rect } from '@/utils/measure-rect';

/** Thời gian món bay tới khung; ô món mới nên hiện ra trễ chừng này để trông như vừa "đáp" xuống. */
export const FLY_MS = 380;
/** Khung nằm trên mốc này (dưới thanh tiêu đề) coi như đã cuộn khuất. */
const TOP_CHROME = 90;

type Flight = { key: number; source: ImageProps['source']; from: Rect; to: Rect };

/**
 * Món vừa chọn bay từ thẻ trong danh sách lên khung đang phối. Đặt `layer` ở cuối View gốc của màn
 * (gắn `rootRef`); khung đích gắn `trayRef`, bộ đếm gắn `counterRef` + `counterStyle` để thay thế khi khung bị cuộn khuất.
 */
export function useFlyToTray() {
  const { height: windowHeight } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const rootRef = useRef<HostInstance>(null);
  const trayRef = useRef<HostInstance>(null);
  const counterRef = useRef<HostInstance>(null);
  const nextKey = useRef(0);
  const [flights, setFlights] = useState<Flight[]>([]);
  const counterScale = useSharedValue(1);

  const fly = async (node: HostInstance | null, source: ImageProps['source']) => {
    if (reduceMotion) return;
    const [root, from, tray, counter] = await Promise.all([rootRef.current, node, trayRef.current, counterRef.current].map(measureRect));
    if (!root || !from) return;
    const trayVisible = tray && tray.y + tray.height > TOP_CHROME && tray.y < windowHeight * 0.7;
    const to = trayVisible ? tray : counter;
    if (!to) return;
    const local = (rect: Rect): Rect => ({ ...rect, x: rect.x - root.x, y: rect.y - root.y });
    nextKey.current += 1;
    const flight = { key: nextKey.current, source, from: local(from), to: local(to) };
    setFlights((current) => [...current, flight]);
  };

  const land = (key: number) => {
    setFlights((current) => current.filter((item) => item.key !== key));
    counterScale.set(withSequence(withTiming(1.35, { duration: 110 }), withSpring(1, { damping: 9, stiffness: 220 })));
  };
  const counterStyle = useAnimatedStyle(() => ({ transform: [{ scale: counterScale.get() }] }));
  const layer = flights.length > 0
    ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
        {flights.map((flight) => <FlyingImage key={flight.key} flight={flight} onDone={() => land(flight.key)}/>)}
      </View>
    : null;
  return { rootRef, trayRef, counterRef, counterStyle, fly, layer };
}

function FlyingImage({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const { from, to } = flight;
  const progress = useSharedValue(0);
  const onDoneRef = useRef(onDone);
  useEffect(() => { onDoneRef.current = onDone; }, [onDone]);
  useEffect(() => {
    const finish = () => onDoneRef.current();
    progress.set(withTiming(1, { duration: FLY_MS, easing: Easing.inOut(Easing.quad) }, () => { scheduleOnRN(finish); }));
  }, [progress]);

  const dx = to.x + to.width / 2 - (from.x + from.width / 2);
  const dy = to.y + to.height / 2 - (from.y + from.height / 2);
  const endScale = Math.max(0.18, Math.min(0.9, Math.min(to.width / from.width, to.height / from.height)));
  const style = useAnimatedStyle(() => {
    const p = progress.get();
    return {
      opacity: interpolate(p, [0, 0.8, 1], [1, 1, 0]),
      transform: [
        // Ngang chạy trước, dọc chạy sau nên đường bay hơi cong.
        { translateX: dx * (1 - (1 - p) * (1 - p)) },
        { translateY: dy * p },
        { scale: interpolate(p, [0, 0.25, 1], [1, 1.08, endScale]) },
      ],
    };
  });
  return <Animated.View style={[{ position: 'absolute', left: from.x, top: from.y, width: from.width, height: from.height }, style]}>
    <Image source={flight.source} style={{ flex: 1 }} contentFit="contain" transition={0}/>
  </Animated.View>;
}
