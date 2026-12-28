import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialPerson, SocialPoll } from '@/types/api';
import { t } from '@/i18n';

/**
 * Ai nhận bình chọn (khớp server/social/poll-audience.ts và web PollAudience.tsx). Máy chủ không còn nhận
 * 'public' khi tạo hay sửa bình chọn; bình chọn cũ có thể vẫn mang nhãn đó nên chỉ dùng để hiển thị.
 */
export type PickableAudience = 'friends' | 'friends_except' | 'specific';
export type AudienceValue = { audience: PickableAudience; excludedIds: string[]; recipientIds: string[] };

export const AUDIENCES: { value: PickableAudience; label: string; hint: string; icon: 'people' | 'minus' | 'check' }[] = [
  { value: 'friends', label: t('Bạn bè'), hint: t('Tất cả bạn bè'), icon: 'people' },
  { value: 'friends_except', label: t('Bạn bè ngoại trừ…'), hint: t('Bỏ bớt vài người'), icon: 'minus' },
  { value: 'specific', label: t('Bạn bè cụ thể'), hint: t('Chỉ những người bạn chọn'), icon: 'check' },
];

/** Nhãn quyền riêng tư của một bình chọn đã tạo (kể cả nhãn 'Công khai' của bình chọn cũ). */
export function audienceLabel(audience: SocialPoll['audience']) {
  if (audience === 'public') return t('Công khai');
  return (AUDIENCES.find((option) => option.value === audience) ?? AUDIENCES[2]!).label.replace('…', '');
}

/** Số người sẽ nhận theo lựa chọn hiện tại (chỉ bạn bè, không còn tính người theo dõi). */
export function audienceCount(value: AudienceValue, friends: SocialPerson[]) {
  if (value.audience === 'friends') return friends.length;
  if (value.audience === 'friends_except') return friends.filter((friend) => !value.excludedIds.includes(friend.id)).length;
  return value.recipientIds.filter((id) => friends.some((friend) => friend.id === id)).length;
}

export function audienceBody(value: AudienceValue): Record<string, unknown> {
  return {
    audience: value.audience,
    ...(value.audience === 'friends_except' ? { excludedIds: value.excludedIds } : {}),
    ...(value.audience === 'specific' ? { recipientIds: value.recipientIds } : {}),
  };
}

/** Giá trị ban đầu khi sửa người nhận của bình chọn đã tạo (giống initialValue ở web PollAudience.tsx). */
export function audienceOfPoll(poll: SocialPoll, friends: SocialPerson[]): AudienceValue {
  // Máy chủ từ chối người nhận không còn là bạn bè, nên chỉ giữ những người vẫn là bạn.
  const recipients = poll.recipients.map((person) => person.id).filter((id) => friends.some((friend) => friend.id === id));
  // Bình chọn 'Công khai' cũ: sửa thành gửi cho đúng những người đang nhận.
  const audience: PickableAudience = poll.audience === 'friends' || poll.audience === 'friends_except' ? poll.audience : 'specific';
  return {
    audience,
    excludedIds: audience === 'friends_except' ? friends.filter((friend) => !recipients.includes(friend.id)).map((friend) => friend.id) : [],
    recipientIds: audience === 'specific' ? recipients : [],
  };
}

/** Chọn người nhận: ba lựa chọn, kèm danh sách bạn bè để loại trừ hoặc chọn riêng. */
export function AudiencePicker({ value, onChange, friends, emptyFriends }: {
  value: AudienceValue;
  onChange: (value: AudienceValue) => void;
  friends: SocialPerson[];
  /** Hiện thay cho danh sách khi chưa có bạn bè. */
  emptyFriends?: ReactNode;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const picking = value.audience === 'friends_except' ? 'excludedIds' : value.audience === 'specific' ? 'recipientIds' : null;
  const toggle = (id: string) => {
    if (!picking) return;
    haptic.select();
    const list = value[picking];
    onChange({ ...value, [picking]: list.includes(id) ? list.filter((item) => item !== id) : [...list, id] });
  };

  return <View style={{ gap: spacing.sm }}>
    <View accessibilityRole="radiogroup" style={{ gap: spacing.xs }}>
      {AUDIENCES.map((option) => {
        const selected = value.audience === option.value;
        return <Pressable
          key={option.value}
          accessibilityRole="radio"
          accessibilityState={{ selected }}
          onPress={() => { haptic.select(); onChange({ ...value, audience: option.value }); }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: 1.5, borderColor: selected ? brand.primary : colors.separator, backgroundColor: selected ? brand.secondary : colors.surface }}>
          <AppIcon name={option.icon} size={18} color={selected ? brand.primary : colors.secondaryLabel}/>
          <View style={{ flex: 1, gap: 1 }}>
            <AppText style={{ fontSize: 15, fontWeight: '700', color: colors.label }}>{option.label}</AppText>
            <AppText variant="caption">{option.hint}</AppText>
          </View>
          <AppIcon name={selected ? 'checkboxOn' : 'checkboxOff'} size={20} color={selected ? brand.primary : colors.secondaryLabel}/>
        </Pressable>;
      })}
    </View>
    {friends.length === 0
      ? emptyFriends ?? null
      : picking && <View style={{ gap: spacing.xs }}>
          <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>
            {picking === 'recipientIds' ? t('Chọn người nhận · ') + value.recipientIds.length : t('Chạm để bỏ người không nhận · ') + value.excludedIds.length}
          </AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
            {friends.map((friend) => {
              const marked = value[picking].includes(friend.id);
              const receives = picking === 'recipientIds' ? marked : !marked;
              return <Pressable
                key={friend.id}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: receives }}
                accessibilityLabel={friend.name + (receives ? t(', nhận bình chọn') : t(', không nhận'))}
                onPress={() => toggle(friend.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, paddingHorizontal: 12, borderRadius: radius.full, backgroundColor: receives ? brand.primary : colors.groupedBackground, borderWidth: 1, borderColor: receives ? brand.primary : colors.separator }}>
                <AppIcon name={receives ? 'check' : 'minus'} size={14} color={receives ? colors.onBrand : colors.secondaryLabel}/>
                <AppText variant="caption" style={{ fontWeight: '700', color: receives ? colors.onBrand : colors.label, textDecorationLine: receives ? 'none' : 'line-through' }}>
                  {friend.name}
                </AppText>
              </Pressable>;
            })}
          </View>
        </View>}
  </View>;
}
