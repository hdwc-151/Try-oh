import { useMutation, useQueryClient } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Switch, TextInput, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { Notice } from '@/components/notice';
import { ApiError, apiRequest } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { REPORT_REASONS, reportReasonText, type ReportReason, type ReportSubject } from '../../../src/shared/social/moderation';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';
import { showDialog } from '@/components/app-dialog';

const postSocial = (action: string, body: Record<string, unknown>) => apiRequest<SocialSnapshot>('/api/social/' + action, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/**
 * Báo cáo một người dùng (kèm bài đăng / bình chọn / trang cá nhân bị báo cáo), tuỳ chọn chặn luôn.
 * Mở bằng router.push({ pathname: '/report', params: { targetId, name, kind, id } }).
 */
export default function ReportRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ targetId?: string; name?: string; kind?: string; id?: string }>();
  const kind: ReportSubject['kind'] = params.kind === 'post' || params.kind === 'poll' ? params.kind : 'profile';
  const name = params.name ?? '';
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const submit = useMutation({
    mutationFn: async () => {
      if (!params.targetId || !reason) throw new Error(t('Hãy chọn lý do báo cáo.'));
      const content = kind === 'post' && params.id ? { postId: params.id } : kind === 'poll' && params.id ? { pollId: params.id } : {};
      let snapshot: SocialSnapshot | null = null;
      let alreadyReported = false;
      try {
        snapshot = await postSocial('report', { targetId: params.targetId, reason: reportReasonText(reason, { kind, id: params.id }, detail), ...content });
      } catch (error) {
        // 409: đã có báo cáo đang mở về người này (vd. báo cáo hồ sơ lần hai). Vẫn chặn nếu người dùng chọn.
        if (!(error instanceof ApiError && error.status === 409)) throw error;
        alreadyReported = true;
      }
      if (alsoBlock) snapshot = await postSocial('block', { targetId: params.targetId });
      return { snapshot, alreadyReported, blocked: alsoBlock };
    },
    onSuccess: ({ snapshot }) => {
      if (snapshot) void storeSocialSnapshot(queryClient, snapshot);
      void queryClient.invalidateQueries({ queryKey: ['social-profile'] });
    },
  });

  const send = () => submit.mutate(undefined, {
    onSuccess: ({ alreadyReported, blocked }) => {
      haptic.success();
      const thanks = alreadyReported ? t('Bạn đã báo cáo người này. Đội ngũ đang xem xét.') : t('Cảm ơn bạn. Fitsy sẽ xem xét báo cáo này.');
      showDialog(blocked ? t('Đã chặn {0}.', name) : thanks, blocked ? thanks : undefined);
      // Trang cá nhân bên dưới (app/user/[id].tsx) tự đóng khi thấy người đó đã bị chặn, nên ở đây chỉ đóng màn Báo cáo.
      if (mountedRef.current) router.back();
    },
  });

  return <>
    <Stack.Screen options={{ title: t('Báo cáo nội dung') }}/>
    <KeyboardScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <AppText variant="subhead">{t('{0} sẽ không biết ai đã báo cáo.', name)}</AppText>
      <View accessibilityRole="radiogroup" style={{ gap: spacing.sm }}>
        {REPORT_REASONS.map((value) => {
          const selected = reason === value;
          return <Pressable
            key={value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            onPress={() => { haptic.select(); setReason(value); }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: selected ? 2 : 1, borderColor: selected ? brand.primary : colors.separator, backgroundColor: colors.surface }}>
            <AppIcon name={selected ? 'checkboxOn' : 'checkboxOff'} size={20} color={selected ? brand.primary : colors.secondaryLabel}/>
            <AppText variant="body" style={{ flex: 1 }}>{t(value)}</AppText>
          </Pressable>;
        })}
      </View>
      <TextInput
        accessibilityLabel={t('Thêm chi tiết (không bắt buộc)')}
        value={detail}
        onChangeText={setDetail}
        maxLength={800}
        multiline
        placeholder={t('Thêm chi tiết (không bắt buộc)')}
        placeholderTextColor={colors.secondaryLabel}
        style={{ minHeight: 88, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16, textAlignVertical: 'top' }}/>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surface }}>
        <AppText variant="body" style={{ flex: 1 }}>{t('Chặn luôn {0}', name)}</AppText>
        <Switch value={alsoBlock} onValueChange={setAlsoBlock} accessibilityLabel={t('Chặn luôn {0}', name)}/>
      </View>
      {submit.error && <Notice tone="error" text={submit.error instanceof Error ? submit.error.message : t('Thao tác thất bại.')}/>}
      <AppButton title={t('Gửi báo cáo')} loading={submit.isPending} disabled={!reason || !params.targetId} onPress={send}/>
    </KeyboardScrollView>
  </>;
}
