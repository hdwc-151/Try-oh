import { useEffect, useState, type ComponentProps } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { t } from '@/i18n';

type TextFieldProps = ComponentProps<typeof TextInput> & {
  label: string;
  /** Có giá trị thì ô là ô mật khẩu với nút Hiện/Ẩn. */
  passwordVisible?: boolean;
  onTogglePasswordVisible?: () => void;
  error?: boolean;
  /** Dòng gợi ý nhỏ dưới ô. */
  hint?: string;
};

/** Ô nhập có nhãn, viền đổi màu khi đang gõ; dùng chung cho đăng nhập và cài đặt. */
export function TextField({ label, passwordVisible, onTogglePasswordVisible, error = false, hint, onFocus, onBlur, editable, ref, ...props }: TextFieldProps) {
  const colors = useColors();
  const brand = useBrandColors();
  const [focused, setFocused] = useState(false);
  const isPassword = passwordVisible !== undefined;
  const reduceMotion = useReducedMotion();
  // 0 = nghỉ, 1 = đang gõ, 2 = lỗi: viền chuyển màu mượt thay vì nhảy tức thì.
  const state = useSharedValue(0);
  const shake = useSharedValue(0);
  const target = error ? 2 : focused ? 1 : 0;
  useEffect(() => {
    state.set(withTiming(target, { duration: reduceMotion ? 0 : 180 }));
  }, [target, reduceMotion, state]);
  // Ô vừa báo lỗi thì rung ngang một nhịp ngắn.
  useEffect(() => {
    if (!error || reduceMotion) return;
    shake.set(withSequence(withTiming(-6, { duration: 50 }), withTiming(6, { duration: 80 }), withTiming(-4, { duration: 70 }), withTiming(0, { duration: 60 })));
  }, [error, reduceMotion, shake]);
  const frame = useAnimatedStyle(() => ({
    borderColor: interpolateColor(state.get(), [0, 1, 2], [colors.separator, brand.accent, colors.destructive]),
    transform: [{ translateX: shake.get() }],
  }));
  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{label}</AppText>
      <Animated.View style={[{
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        borderWidth: focused ? 1.5 : 1,
        borderRadius: radius.lg,
        borderCurve: 'continuous',
        backgroundColor: editable === false ? colors.groupedBackground : colors.surface,
        boxShadow: focused ? '0 0 0 3px rgba(110, 75, 242, 0.12)' : undefined,
      }, frame]}>
        <TextInput
          ref={ref}
          {...props}
          editable={editable}
          accessibilityLabel={props.accessibilityLabel ?? label}
          accessibilityHint={props.accessibilityHint ?? hint}
          secureTextEntry={isPassword ? !passwordVisible : props.secureTextEntry}
          placeholderTextColor={colors.secondaryLabel}
          onFocus={(event) => { setFocused(true); onFocus?.(event); }}
          onBlur={(event) => { setFocused(false); onBlur?.(event); }}
          style={[{ flex: 1, minHeight: 50, paddingHorizontal: spacing.md, color: editable === false ? colors.secondaryLabel : colors.label, fontSize: 16 }, props.multiline && { paddingVertical: spacing.sm }, props.style]}
        />
        {isPassword && onTogglePasswordVisible && <Pressable
          accessibilityRole="button"
          accessibilityLabel={passwordVisible ? t('Ẩn mật khẩu') : t('Hiện mật khẩu')}
          onPress={onTogglePasswordVisible}
          hitSlop={8}
          style={({ pressed }) => ({ paddingHorizontal: spacing.md, opacity: pressed ? 0.55 : 1 })}>
          <AppText selectable={false} variant="caption" style={{ color: brand.accent, fontWeight: '800' }}>
            {passwordVisible ? t('Ẩn') : t('Hiện')}
          </AppText>
        </Pressable>}
      </Animated.View>
      {hint ? <AppText variant="caption">{hint}</AppText> : null}
    </View>
  );
}
