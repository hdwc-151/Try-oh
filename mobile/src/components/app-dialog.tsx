import { useState, useSyncExternalStore } from 'react';
import { type AlertButton, type AlertOptions, Modal, Pressable, ScrollView, Switch, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';

import { AppText } from '@/components/app-text';
import { PressableScale } from '@/components/pressable-scale';
import { haptic } from '@/services/haptics';
import { t } from '@/i18n';
import { radius, spacing, useBrandColors, useColors } from '@/theme';

/** Một nút gạt trong hộp (vd. lựa chọn kèm lời mời kết bạn); `onChange` chạy mỗi lần gạt. */
export type DialogToggle = { label: string; value: boolean; onChange: (value: boolean) => void };
export type DialogOptions = AlertOptions & { toggle?: DialogToggle };

type DialogRequest = { id: number; title: string; message?: string; buttons: AlertButton[]; cancelable: boolean; onDismiss?: () => void; toggle?: DialogToggle };

/**
 * Hộp xác nhận theo giao diện Fitsy, thay cho `Alert.alert` (trên Android là hộp mặc định, nút chữ in hoa).
 * Cùng cách gọi với `Alert.alert(title, message, buttons, options)`. Hộp mới mở khi đang có hộp khác thì xếp hàng
 * (vd. chọn "Chặn" trong menu rồi mới hỏi xác nhận chặn).
 */
let queue: DialogRequest[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function showDialog(title: string, message?: string, buttons?: AlertButton[], options?: DialogOptions) {
  queue = [...queue, {
    id: nextId++,
    title,
    message,
    buttons: buttons?.length ? buttons : [{ text: 'OK' }],
    // Chạm ra ngoài để đóng như Alert: mặc định được, trừ khi gọi rõ `cancelable: false`.
    cancelable: options?.cancelable !== false,
    onDismiss: options?.onDismiss,
    toggle: options?.toggle,
  }];
  emit();
}

function close(request: DialogRequest, after?: () => void) {
  queue = queue.filter((item) => item.id !== request.id);
  emit();
  after?.();
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
const getSnapshot = () => queue;

/** Đặt một lần ở gốc app (app/_layout.tsx). */
export function AppDialogHost() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)[0];
  const colors = useColors();
  const brand = useBrandColors();
  if (!current) return null;

  const cancelButton = current.buttons.find((button) => button.style === 'cancel');
  const dismiss = () => {
    if (!current.cancelable) return;
    close(current, () => { cancelButton?.onPress?.(); current.onDismiss?.(); });
  };
  // Nút huỷ đứng đầu hàng (bên trái), nút hành động sau. Nhiều hơn 2 nút thì xếp dọc, nút huỷ xuống cuối.
  const ordered = [...current.buttons.filter((button) => button.style !== 'cancel'), ...(cancelButton ? [cancelButton] : [])];
  const stacked = current.buttons.length > 2;
  const buttons = stacked ? ordered : [...(cancelButton ? [cancelButton] : []), ...current.buttons.filter((button) => button.style !== 'cancel')];

  return <Modal visible transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={dismiss}>
    <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(120)} style={{ flex: 1, justifyContent: 'center', padding: spacing.lg }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cancelButton?.text ?? t('Đóng')}
        onPress={dismiss}
        style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(14, 16, 34, 0.45)' }}/>
      <Animated.View
        key={current.id}
        entering={ZoomIn.duration(180).withInitialValues({ transform: [{ scale: 0.94 }] })}
        accessibilityViewIsModal
        style={{ alignSelf: 'center', width: '100%', maxWidth: 400, maxHeight: '80%', padding: spacing.lg, gap: spacing.md, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface, boxShadow: '0 12px 32px rgba(14, 16, 34, 0.18)' }}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: spacing.sm }} bounces={false}>
          <AppText variant="headline" accessibilityRole="header" style={{ fontSize: 19 }}>{current.title}</AppText>
          {!!current.message && <AppText variant="body" style={{ color: colors.secondaryLabel, lineHeight: 22 }}>{current.message}</AppText>}
          {current.toggle && <DialogSwitch key={current.id} toggle={current.toggle}/>}
        </ScrollView>
        <View style={{ flexDirection: stacked ? 'column' : 'row', gap: spacing.sm, marginTop: spacing.xs }}>
          {buttons.map((button, index) => {
            const isCancel = button.style === 'cancel';
            const isDestructive = button.style === 'destructive';
            // Nút chính (đậm) là nút hành động cuối cùng khi chỉ có hai nút; các nút còn lại nhạt.
            const isPrimary = !isCancel && !isDestructive && !stacked && index === buttons.length - 1;
            const backgroundColor = isDestructive ? colors.destructiveBackground : isPrimary ? brand.primary : isCancel ? 'transparent' : colors.groupedBackground;
            const textColor = isDestructive ? colors.destructive : isPrimary ? colors.onBrand : colors.label;
            const label = button.text ?? 'OK';
            return <PressableScale
              key={label + index}
              accessibilityRole="button"
              accessibilityLabel={label}
              scaleTo={0.96}
              onPress={() => { haptic.light(); close(current, button.onPress ? () => button.onPress?.() : undefined); }}
              style={{
                flex: stacked ? undefined : 1,
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                paddingHorizontal: spacing.md,
                borderRadius: radius.full,
                borderCurve: 'continuous',
                backgroundColor,
                borderWidth: isCancel ? 1 : 0,
                borderColor: colors.separator,
              }}>
              <AppText selectable={false} variant="headline" numberOfLines={1} style={{ color: textColor, fontSize: 16 }}>{label}</AppText>
            </PressableScale>;
          })}
        </View>
      </Animated.View>
    </Animated.View>
  </Modal>;
}

function DialogSwitch({ toggle }: { toggle: DialogToggle }) {
  const colors = useColors();
  const [value, setValue] = useState(toggle.value);
  return <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs, padding: spacing.md, borderRadius: radius.lg, borderCurve: 'continuous', backgroundColor: colors.groupedBackground }}>
    <AppText variant="subhead" style={{ flex: 1, color: colors.label }}>{toggle.label}</AppText>
    <Switch value={value} accessibilityLabel={toggle.label} onValueChange={(next) => { setValue(next); toggle.onChange(next); }}/>
  </View>;
}
