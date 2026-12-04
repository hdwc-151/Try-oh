import { Redirect } from 'expo-router';
import { Tabs, type BottomTabBarProps } from 'expo-router/js-tabs';
import { useEffect, useRef } from 'react';
import { Keyboard, Platform, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { AppIcon, type AppIconName } from '@/components/icon';
import { PressableScale } from '@/components/pressable-scale';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { useAuth } from '@/providers/auth-provider';
import { ChromeProvider, useChrome } from '@/providers/chrome-provider';
import { haptic } from '@/services/haptics';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import { languageUi } from '../../../src/shared/wardrobe/ui-language';

/**
 * Thanh tab dưới: Tủ đồ · Khám phá · Thử đồ AI (giữa, nổi bật) · Outfit · Cá nhân.
 * Chỉ có icon, tên tab nằm trong nhãn trợ năng. Shop chưa mở cho người dùng thường
 * (sau này đi cùng tài khoản KOC/KOL/admin) nên không có tab.
 * Thanh tự vẽ (không dùng tab bar hệ thống) để thu/hiện mượt khi cuộn trên cả iOS lẫn Android.
 */
const TAB_ICONS: Record<string, { label: string; icon: AppIconName; iconActive: AppIconName; center?: boolean }> = {
  wardrobe: { label: 'Tủ đồ', icon: 'wardrobe', iconActive: 'wardrobeFill' },
  friends: { label: 'Khám phá', icon: 'explore', iconActive: 'exploreFill' },
  home: { label: 'Thử đồ AI', icon: 'hanger', iconActive: 'hanger', center: true },
  favorites: { label: 'Outfit', icon: 'heart', iconActive: 'heartFill' },
  profile: { label: 'Cá nhân', icon: 'person', iconActive: 'personFill' },
};

const BAR_HEIGHT = 64;

export const unstable_settings = { anchor: 'home' };

export default function AppTabs() {
  const { session } = useAuth();
  const { language } = useWardrobeLanguage();
  const copy = languageUi[language];
  if (!session) return <Redirect href="/auth"/>;
  return (
    <ChromeProvider>
      <Tabs
        backBehavior="initialRoute"
        screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.background } }}
        tabBar={(props) => <FitsyTabBar {...props}/>}>
        <Tabs.Screen name="wardrobe" options={{ title: copy.wardrobe }}/>
        <Tabs.Screen name="friends" options={{ title: 'Khám phá' }}/>
        <Tabs.Screen name="home" options={{ title: 'Thử đồ AI' }}/>
        <Tabs.Screen name="favorites" options={{ title: copy.outfits }}/>
        <Tabs.Screen name="profile" options={{ title: copy.profile }}/>
      </Tabs>
    </ChromeProvider>
  );
}

function FitsyTabBar({ state, emitter, navigateToTab, insets }: BottomTabBarProps) {
  const { language } = useWardrobeLanguage();
  const copy = languageUi[language];
  const brand = useBrandColors();
  const chrome = useChrome();
  const total = BAR_HEIGHT + insets.bottom;

  // Đổi tab thì luôn hiện lại khung, kể cả khi màn trước đã cuộn thu nó lại.
  useEffect(() => {
    chrome?.show();
  }, [chrome, state.index]);

  // Android vẽ tràn viền nên thanh tab bị đẩy lên trên bàn phím: thu thanh lại khi bàn phím mở.
  useEffect(() => {
    if (Platform.OS !== 'android' || !chrome) return;
    const shown = Keyboard.addListener('keyboardDidShow', () => chrome.hide());
    const hidden = Keyboard.addListener('keyboardDidHide', () => chrome.show());
    return () => { shown.remove(); hidden.remove(); };
  }, [chrome]);

  // Thu chiều cao thật (không chỉ trượt) để nội dung phía trên giãn ra lấp chỗ trống.
  const outer = useAnimatedStyle(() => ({ height: total * (1 - (chrome ? chrome.hidden.get() : 0)) }));
  const inner = useAnimatedStyle(() => ({ transform: [{ translateY: total * (chrome ? chrome.hidden.get() : 0) * 0.4 }] }));

  return (
    <Animated.View style={[{ overflow: 'hidden', backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.separator }, outer]}>
      <Animated.View
        accessibilityRole="tablist"
        style={[{ height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: spacing.sm }, inner]}>
        {state.routes.map((route, index) => {
          const config = TAB_ICONS[route.name];
          if (!config) return null;
          const label = route.name === 'wardrobe' ? copy.wardrobe : route.name === 'favorites' ? copy.outfits
            : route.name === 'profile' ? copy.profile : config.label;
          const focused = index === state.index;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              haptic.select();
              navigateToTab(route.key);
            }
          };
          const onLongPress = () => emitter.emit({ type: 'tabLongPress', target: route.key });

          if (config.center) {
            return (
              <PressableScale
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={label}
                scaleTo={0.92}
                onPress={onPress}
                onLongPress={onLongPress}
                style={{ width: 64, height: 52, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: brand.primary,
                  boxShadow: focused ? '0 6px 16px rgba(20, 26, 60, 0.28)' : '0 3px 8px rgba(20, 26, 60, 0.18)',
                  borderWidth: focused ? 3 : 0,
                  borderColor: brand.secondary,
                }}>
                  <AppIcon name={config.icon} size={26} color={colors.onBrand}/>
                </View>
              </PressableScale>
            );
          }

          return (
            <PressableScale
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={label}
              scaleTo={0.9}
              onPress={onPress}
              onLongPress={onLongPress}
              style={{ minWidth: 52, height: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.full }}>
              <TabGlyph focused={focused} icon={focused ? config.iconActive : config.icon}/>
            </PressableScale>
          );
        })}
      </Animated.View>
    </Animated.View>
  );
}

const PILL_SPRING = { damping: 14, stiffness: 220, mass: 0.7 };
const ICON_SPRING = { damping: 7, stiffness: 320, mass: 0.6 };

/**
 * Icon của tab thường: viên nền tím nở ra từ giữa khi được chọn, icon nảy nhẹ một nhịp.
 * Viên nền là lớp riêng (không phải nền của nút) nên chỉ animate transform + opacity.
 */
function TabGlyph({ focused, icon }: { focused: boolean; icon: AppIconName }) {
  const brand = useBrandColors();
  const reduceMotion = useReducedMotion();
  const active = useSharedValue(focused ? 1 : 0);
  const bounce = useSharedValue(1);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduceMotion) { active.set(focused ? 1 : 0); return; }
    active.set(withSpring(focused ? 1 : 0, PILL_SPRING));
    if (focused) bounce.set(withSequence(withTiming(0.78, { duration: 90 }), withSpring(1, ICON_SPRING)));
  }, [focused, reduceMotion, active, bounce]);

  const pill = useAnimatedStyle(() => ({ opacity: Math.min(1, active.get()), transform: [{ scaleX: 0.4 + active.get() * 0.6 }, { scaleY: 0.5 + active.get() * 0.5 }] }));
  const glyph = useAnimatedStyle(() => ({ transform: [{ scale: bounce.get() }] }));

  return (
    <View style={{ minWidth: 52, height: 48, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: radius.full, backgroundColor: brand.secondary }, pill]}/>
      <Animated.View style={glyph}>
        <AppIcon name={icon} size={24} color={focused ? brand.accent : brand.primary}/>
      </Animated.View>
    </View>
  );
}
