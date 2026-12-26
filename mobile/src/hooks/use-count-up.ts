import { useEffect, useRef, useState } from 'react';
import { useReducedMotion } from 'react-native-reanimated';

/**
 * Đếm từ giá trị đang hiện tới `target` (easeOutCubic). Lần đầu đếm từ 0 lên; lần sau (ví dụ theo dõi thêm một người)
 * chỉ chạy đoạn chênh lệch. Giảm chuyển động thì nhảy thẳng tới giá trị cuối.
 */
export function useCountUp(target: number, duration = 650) {
  const reduceMotion = useReducedMotion();
  const [shown, setShown] = useState(0);
  const current = useRef(0);

  useEffect(() => {
    if (reduceMotion) return;
    const from = current.current;
    if (from === target) return;
    const start = Date.now();
    let frame = 0;
    const tick = () => {
      const t = Math.min(1, (Date.now() - start) / duration);
      const value = Math.round(from + (target - from) * (1 - Math.pow(1 - t, 3)));
      current.current = value;
      setShown(value);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration, reduceMotion]);

  return reduceMotion ? target : shown;
}
