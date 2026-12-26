import { useIsFocused } from 'expo-router';
import { createContext, use, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode, type RefObject } from 'react';
import { Pressable, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { haptic } from '@/services/haptics';
import { guide } from '@/services/guide-store';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { measureRect, type Rect } from '@/utils/measure-rect';
import { pickStep, type GuideStep, type GuideTask } from '../../../../src/shared/guide/tasks';
import { t } from '@/i18n';

type Press = () => void;
type Anchor = { node: RefObject<HostInstance | null>; press: RefObject<Press | undefined>; scope: string };
/** `paused`: việc đang hướng dẫn không có nút nào trên màn hiện tại. */
export type CoachView = { step: GuideStep; anchor: Anchor; rect: Rect } | 'paused' | null;

const ROOT = 'root';
const anchors = new Map<string, Anchor[]>();
let coach: CoachView = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getCoach = () => coach;
export const useCoach = () => useSyncExternalStore(subscribe, getCoach, getCoach);

const sameView = (a: CoachView, b: CoachView) => {
  if (a === b) return true;
  if (!a || !b || a === 'paused' || b === 'paused') return false;
  return a.step.id === b.step.id && a.anchor === b.anchor
    && a.rect.x === b.rect.x && a.rect.y === b.rect.y && a.rect.width === b.rect.width && a.rect.height === b.rect.height;
};
const show = (next: CoachView) => {
  if (sameView(coach, next)) return;
  coach = next;
  listeners.forEach((listener) => listener());
};
const latestAnchor = (id: string) => anchors.get(id)?.at(-1) ?? null;

const TICK_MS = 120;
/** Chờ màn hình ổn định rồi mới đổi ô, để chuyển màn hay tấm trượt đang mở không làm ô nhấp nháy. */
const SETTLE_MS = 350;
const PAUSE_AFTER_MS = 900;

/** Theo dõi màn hình để biết đang cần chỉ vào nút nào. Chỉ chạy khi có việc đang hướng dẫn. */
export function useCoachTracker(task: GuideTask | null, acked: string[]) {
  useEffect(() => {
    if (!task) return;
    let active = true;
    let candidate: string | null = null;
    let since = Date.now();
    const tick = async () => {
      const step = pickStep(task.steps, (id) => anchors.has(id), acked);
      const now = Date.now();
      if ((step?.id ?? null) !== candidate) {
        candidate = step?.id ?? null;
        since = now;
      }
      if (now - since < (step ? SETTLE_MS : PAUSE_AFTER_MS)) { show(null); return; }
      if (!step) { show('paused'); return; }
      const anchor = latestAnchor(step.id);
      const rect = anchor && await measureRect(anchor.node.current);
      if (!active || candidate !== step.id || !anchor) return;
      show(rect ? { step, anchor, rect } : null);
    };
    const timer = setInterval(() => void tick(), TICK_MS);
    return () => {
      active = false;
      clearInterval(timer);
      show(null);
    };
  }, [task, acked]);
}

const ScopeContext = createContext(ROOT);

/**
 * Đánh dấu một nút để hướng dẫn chỉ vào. Không truyền `id` khi nút đang bị khoá hoặc chưa tới lượt.
 * `press`: việc nút chính của ô bấm hộ. `style` để giữ bố cục cũ (vd. `flex: 1`).
 */
export function GuideTarget({ id, press, style, children }: { id?: string; press?: Press; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const node = useRef<HostInstance>(null);
  const pressRef = useRef(press);
  useEffect(() => { pressRef.current = press; });
  const scope = use(ScopeContext);
  const focused = useIsFocused();
  useEffect(() => {
    if (!id || !focused) return;
    const anchor: Anchor = { node, press: pressRef, scope };
    anchors.set(id, [...(anchors.get(id) ?? []), anchor]);
    return () => {
      const rest = (anchors.get(id) ?? []).filter((item) => item !== anchor);
      if (rest.length) anchors.set(id, rest);
      else anchors.delete(id);
    };
  }, [id, focused, scope]);
  return <View ref={node} collapsable={false} style={style}>{children}</View>;
}

/**
 * Bọc nội dung nằm ở lớp nổi riêng (tấm trượt, màn mở dạng modal): lớp phủ ở gốc app bị lớp đó che,
 * nên ô hướng dẫn phải vẽ ngay trong nó.
 */
export function GuideScope({ children }: { children: ReactNode }) {
  const scope = useId();
  return <ScopeContext value={scope}>
    {children}
    <GuideOverlay scope={scope}/>
  </ScopeContext>;
}

/** `top`, `bottom`: phần bị thanh trạng thái, thanh tab che. */
export function GuideOverlay({ scope = ROOT, top = 0, bottom = 0 }: { scope?: string; top?: number; bottom?: number }) {
  const view = useCoach();
  if (!view || view === 'paused' || view.anchor.scope !== scope) return null;
  return <CoachBubble key={view.step.id} view={view} top={top} bottom={bottom}/>;
}

const SHADE = 'rgba(14, 16, 34, 0.5)';
const PAD = 6;
const EDGE = 12;
const MAX_WIDTH = 340;
/** Chỗ tối thiểu cho khung chữ ở trên hoặc dưới nút. */
const ROOM = 150;

function CoachBubble({ view: { step, anchor, rect }, top, bottom }: { view: Exclude<CoachView, 'paused' | null>; top: number; bottom: number }) {
  const colors = useColors();
  const brand = useBrandColors();
  const root = useRef<HostInstance>(null);
  // Vị trí nút đo theo cửa sổ; lớp phủ có thể không bắt đầu từ góc cửa sổ (dưới header) nên phải trừ đi.
  const [area, setArea] = useState<Rect | null>(null);

  const x = rect.x - (area?.x ?? 0);
  const y = rect.y - (area?.y ?? 0);
  const height = area?.height ?? 0;
  const width = area?.width ?? 0;
  const middle = y + rect.height / 2;
  const offscreen = middle < top + EDGE ? 'up' : middle > height - bottom - EDGE ? 'down' : null;
  const hole = { left: x - PAD, top: y - PAD, right: x + rect.width + PAD, bottom: y + rect.height + PAD };
  const cardWidth = Math.min(MAX_WIDTH, width - EDGE * 2);
  const cardLeft = Math.max(EDGE, Math.min(x + rect.width / 2 - cardWidth / 2, width - cardWidth - EDGE));
  const cardPlace: ViewStyle = offscreen
    ? { left: (width - cardWidth) / 2, bottom: bottom + EDGE }
    : height - bottom - hole.bottom >= ROOM
      ? { left: cardLeft, top: hole.bottom + EDGE }
      : hole.top - top >= ROOM
        ? { left: cardLeft, bottom: height - hole.top + EDGE }
        : { left: cardLeft, bottom: bottom + EDGE };
  const canPress = step.action === 'ack' || (step.action === 'click' && !offscreen);

  return <View
    ref={root}
    collapsable={false}
    pointerEvents="box-none"
    onLayout={() => void measureRect(root.current).then(setArea)}
    style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
    {area && <>
      {!offscreen && <Animated.View entering={FadeIn.duration(160)} pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: Math.max(0, hole.top), backgroundColor: SHADE }}/>
        <View style={{ position: 'absolute', top: Math.max(0, hole.bottom), left: 0, right: 0, bottom: 0, backgroundColor: SHADE }}/>
        <View style={{ position: 'absolute', top: Math.max(0, hole.top), left: 0, width: Math.max(0, hole.left), height: hole.bottom - Math.max(0, hole.top), backgroundColor: SHADE }}/>
        <View style={{ position: 'absolute', top: Math.max(0, hole.top), left: hole.right, right: 0, height: hole.bottom - Math.max(0, hole.top), backgroundColor: SHADE }}/>
        <View style={{ position: 'absolute', top: hole.top, left: hole.left, width: hole.right - hole.left, height: hole.bottom - hole.top, borderWidth: 2, borderColor: '#FFFFFF', borderRadius: radius.md }}/>
      </Animated.View>}
      <Animated.View
        entering={FadeIn.duration(160)}
        accessibilityLiveRegion="polite"
        style={[{ position: 'absolute', width: cardWidth, padding: spacing.md, gap: spacing.sm, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.separator, boxShadow: '0 8px 24px rgba(20, 26, 60, 0.25)' }, cardPlace]}>
        <AppText variant="body" style={{ fontWeight: '600', color: colors.label }}>{step.body}</AppText>
        {offscreen && <AppText variant="caption">{offscreen === 'up' ? t('Cuộn lên để thấy nút này.') : t('Cuộn xuống để thấy nút này.')}</AppText>}
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: spacing.sm }}>
          <Pressable accessibilityRole="button" hitSlop={6} onPress={() => { haptic.select(); guide.stop(); }} style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.md }}>
            <AppText selectable={false} variant="subhead" style={{ fontWeight: '600' }}>{t('Bỏ qua')}</AppText>
          </Pressable>
          {canPress && <Pressable
            accessibilityRole="button"
            onPress={() => {
              haptic.light();
              if (step.action === 'ack') guide.ack(step.id);
              else anchor.press.current?.();
            }}
            style={{ minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.full, backgroundColor: brand.primary }}>
            <AppText selectable={false} variant="subhead" style={{ fontWeight: '700', color: colors.onBrand }}>{step.action === 'ack' ? t('Tiếp') : step.actionLabel}</AppText>
          </Pressable>}
        </View>
      </Animated.View>
    </>}
  </View>;
}
