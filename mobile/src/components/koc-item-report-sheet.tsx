import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { Notice } from '@/components/notice';
import { ApiError } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { reportKocItem } from '@/services/koc-api';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import { KOC_REPORT_NOTE_LIMIT, KOC_REPORT_REASONS, type KocReportReason, type KocReportResult } from '@/types/api';
import { t } from '@/i18n';

export type KocReportTarget = { postId: string; position: number; label: string };

/**
 * Tấm "Báo sản phẩm không đúng" cho một món trong bài KOC: chọn lý do, thêm ghi chú (không bắt buộc).
 * Mỗi người chỉ báo một lần mỗi món; danh tính người báo không hiện với KOC.
 */
export function KocItemReportSheet({ target, visible, onClose, onClosed, onReported }: {
  target: KocReportTarget | null;
  visible: boolean;
  onClose: () => void;
  onClosed: () => void;
  onReported: (target: KocReportTarget, result: KocReportResult) => void;
}) {
  const colors = useColors();
  const brand = useBrandColors();
  const [reason, setReason] = useState<KocReportReason | null>(null);
  const [note, setNote] = useState('');
  const report = useMutation({
    mutationFn: ({ target: item, reason: picked, note: text }: { target: KocReportTarget; reason: KocReportReason; note: string }) =>
      reportKocItem(item.postId, item.position, text.trim() ? { reason: picked, note: text.trim() } : { reason: picked }),
    onSuccess: (result, variables) => onReported(variables.target, result),
    // Đã báo từ máy khác (409): coi như đã báo để khoá món, không mời báo lại.
    onError: (error, variables) => {
      if (error instanceof ApiError && error.status === 409) onReported(variables.target, { reported: true, hidden: false });
    },
  });
  const reset = () => { setReason(null); setNote(''); report.reset(); onClosed(); };
  const submit = () => {
    if (!target || !reason) return;
    report.mutate({ target, reason, note });
  };

  return <BottomSheet visible={visible} title={t('Báo sản phẩm không đúng')} onClose={onClose} onClosed={reset} dismissable={!report.isPending}>
    {target && <AppText variant="subhead">{t('Món:')}{' '}<AppText variant="subhead" style={{ color: colors.label, fontWeight: '700' }}>{target.label}</AppText>{t('. Sản phẩm gắn kèm khác với món trong ảnh ở điểm nào?')}</AppText>}
    <View accessibilityRole="radiogroup" accessibilityLabel={t('Lý do')} style={{ borderRadius: radius.xl, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: colors.surface }}>
      {KOC_REPORT_REASONS.map((option, index) => {
        const checked = reason === option.id;
        return <Pressable
          key={option.id}
          accessibilityRole="radio"
          accessibilityState={{ checked, disabled: report.isPending }}
          accessibilityLabel={option.label}
          disabled={report.isPending}
          onPress={() => { haptic.select(); setReason(option.id); }}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 52, paddingHorizontal: spacing.md, borderTopWidth: index === 0 ? 0 : 1, borderTopColor: colors.separator, backgroundColor: pressed ? colors.groupedBackground : 'transparent' })}>
          <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: checked ? brand.accent : colors.separator, alignItems: 'center', justifyContent: 'center' }}>
            {checked && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: brand.accent }}/>}
          </View>
          <AppText variant="body" style={{ flex: 1, fontWeight: checked ? '700' : '400' }}>{option.label}</AppText>
        </Pressable>;
      })}
    </View>
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>{t('Ghi chú (không bắt buộc)')}</AppText>
      <TextInput
        accessibilityLabel={t('Ghi chú cho Fitsy')}
        value={note}
        onChangeText={setNote}
        editable={!report.isPending}
        multiline
        maxLength={KOC_REPORT_NOTE_LIMIT}
        placeholder={t('Ví dụ: áo trong ảnh màu kem, sản phẩm màu trắng')}
        placeholderTextColor={colors.secondaryLabel}
        style={{ minHeight: 88, padding: spacing.md, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.lg, color: colors.label, backgroundColor: colors.surface, fontSize: 16, textAlignVertical: 'top' }}
      />
      <AppText variant="caption" style={{ textAlign: 'right' }}>{Array.from(note).length}/{KOC_REPORT_NOTE_LIMIT}</AppText>
    </View>
    {report.error && <Notice tone="error" text={report.error instanceof Error ? report.error.message : t('Không gửi được báo cáo. Vui lòng thử lại.')}/>}
    <AppButton title={t('Gửi báo cáo')} loading={report.isPending} disabled={!reason || !target} onPress={submit}/>
    <AppButton title={t('Huỷ')} variant="secondary" disabled={report.isPending} onPress={onClose}/>
  </BottomSheet>;
}
