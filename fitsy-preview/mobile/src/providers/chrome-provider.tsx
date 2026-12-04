import { createContext, useCallback, useContext, useMemo, useRef, type ReactNode } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

/**
 * "Khung" của app: header trên cùng và thanh tab dưới cùng. Cuộn xuống thì cả hai thu lại để
 * nhường chỗ cho nội dung, cuộn lên (hoặc về đầu trang, hoặc đổi tab) thì trượt ra lại.
 * `hidden` chạy từ 0 (hiện đủ) tới 1 (thu hết), dùng chung cho header và thanh tab.
 */
type Chrome = { hidden: SharedValue<number>; show: () => void; hide: () => void };

const ChromeContext = createContext<Chrome | null>(null);

export function ChromeProvider({ children }: { children: ReactNode }) {
  const hidden = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  const target = useRef(0);
  const value = useMemo<Chrome>(() => {
    const animateTo = (next: number) => {
      if (target.current === next) return;
      target.current = next;
      hidden.set(reduceMotion ? next : withTiming(next, { duration: 220 }));
    };
    return { hidden, show: () => animateTo(0), hide: () => animateTo(1) };
  }, [hidden, reduceMotion]);
  return <ChromeContext.Provider value={value}>{children}</ChromeContext.Provider>;
}

/** Không nằm trong ChromeProvider (vd. màn mở dạng modal) thì trả về bản không làm gì. */
export function useChrome(): Chrome | null {
  return useContext(ChromeContext);
}

/** Cuộn ít hơn mức này thì bỏ qua, để rung tay hay nảy cuộn không làm khung nhấp nháy. */
const SCROLL_DELTA = 6;
/** Gần đầu trang thì luôn hiện khung. */
const TOP_ZONE = 32;

type ScrollHandler = (event: NativeSyntheticEvent<NativeScrollEvent>) => void;

/**
 * Gắn vào `onScroll` của ScrollView/FlatList (kèm `scrollEventThrottle={16}`).
 * Có thể truyền thêm handler cũ của màn để chạy sau (vd. tải thêm khi gần cuối).
 */
export function useChromeScroll(next?: ScrollHandler): ScrollHandler {
  const chrome = useChrome();
  const lastY = useRef(0);
  return useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const y = contentOffset.y;
    const dy = y - lastY.current;
    lastY.current = y;
    // Nảy ở cuối trang (iOS) tạo ra dy âm giả: bỏ qua phần vượt quá cuối nội dung.
    const pastEnd = y + layoutMeasurement.height > contentSize.height + 1;
    if (chrome) {
      if (y <= TOP_ZONE) chrome.show();
      else if (!pastEnd && dy > SCROLL_DELTA) chrome.hide();
      else if (!pastEnd && dy < -SCROLL_DELTA) chrome.show();
    }
    next?.(event);
  }, [chrome, next]);
}
