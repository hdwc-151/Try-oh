import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { apiRequest } from '@/services/api-client';
import { colors, radius, spacing } from '@/theme';
import type { ModerationReport } from '../../../../server/social/social-service';

type ReportDecision = { id: string; status: 'resolved' | 'dismissed'; hidePosts?: true };

export function ModerationWorkspace({ userId, isAdmin, onOpenWeb }: { userId: string; isAdmin: boolean; onOpenWeb: () => void }) {
  const cache = useQueryClient();
  const reportsKey = ['workspace-reports', userId];
  const reports = useQuery({
    queryKey: reportsKey,
    queryFn: ({ signal }) => apiRequest<{ items: ModerationReport[] }>('/api/admin/moderation/reports', { signal }),
    staleTime: 0,
  });
  const summary = useQuery({
    queryKey: ['workspace-summary', userId],
    queryFn: ({ signal }) => apiRequest<{ users: number; kocUsers: number }>('/api/admin/summary', { signal }),
    enabled: isAdmin,
  });
  const decide = useMutation({
    mutationFn: ({ id, ...decision }: ReportDecision) => apiRequest<void>(`/api/admin/moderation/reports/${encodeURIComponent(id)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(decision),
    }),
    onSuccess: (_, decision) => cache.setQueryData<{ items: ModerationReport[] }>(reportsKey, current => current && ({
      items: current.items.filter(report => report.id !== decision.id),
    })),
    onSettled: () => cache.invalidateQueries({ queryKey: reportsKey }),
  });

  return <>
    <AppText accessibilityRole="header" variant="title">{isAdmin ? 'Quản trị' : 'Kiểm duyệt'}</AppText>
    {isAdmin && summary.data && <View style={styles.card}>
      <AppText variant="headline">Tổng quan tài khoản</AppText>
      <AppText variant="subhead">{summary.data.users} người dùng · {summary.data.kocUsers} nhà sáng tạo</AppText>
    </View>}
    {isAdmin && summary.isError && <AppButton title="Tải lại tổng quan" variant="secondary" onPress={() => void summary.refetch()} />}
    <AppButton title={isAdmin ? 'Quản lý người dùng trên web' : 'Mở trang quản trị trên web'} variant="secondary" onPress={onOpenWeb} />
    <AppText accessibilityRole="header" variant="headline">
      Báo cáo chờ xử lý{reports.data ? ` (${reports.data.items.length})` : ''}
    </AppText>
    {reports.isPending && <AppText variant="subhead" accessibilityLiveRegion="polite">Đang tải báo cáo…</AppText>}
    {reports.isError && <AppButton title="Tải lại báo cáo" variant="secondary" onPress={() => void reports.refetch()} />}
    {reports.data?.items.length === 0 && <AppText variant="subhead">Chưa có báo cáo nào chờ xử lý.</AppText>}
    {decide.isError && <AppText variant="subhead" accessibilityLiveRegion="polite">{decide.error.message}</AppText>}
    {!reports.isError && reports.data?.items.map(report => <View style={styles.card} key={report.id}>
      <AppText variant="headline">{report.targetName || 'Tài khoản bị báo cáo'}</AppText>
      <AppText variant="subhead">{report.reason}</AppText>
      <AppText variant="caption">{report.fromName ? `${report.fromName} · ` : ''}{new Date(report.createdAt).toLocaleString('vi-VN')}</AppText>
      <AppButton title="Đã xử lý" disabled={decide.isPending} onPress={() => decide.mutate({ id: report.id, status: 'resolved' })} />
      <AppButton title="Bỏ qua" variant="secondary" disabled={decide.isPending} onPress={() => decide.mutate({ id: report.id, status: 'dismissed' })} />
      <AppButton title="Ẩn bài của tài khoản" variant="destructive" disabled={decide.isPending} onPress={() => {
        Alert.alert('Ẩn toàn bộ bài đăng?', 'Bài của tài khoản bị báo cáo sẽ bị ẩn khỏi bảng tin.', [
          { text: 'Hủy', style: 'cancel' },
          { text: 'Ẩn bài', style: 'destructive', onPress: () => decide.mutate({ id: report.id, status: 'resolved', hidePosts: true }) },
        ]);
      }} />
    </View>)}
  </>;
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.separator, borderWidth: 1 },
});
