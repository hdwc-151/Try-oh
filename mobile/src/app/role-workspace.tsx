import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Linking, ScrollView, StyleSheet, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { useAuth } from '@/providers/auth-provider';
import { CreatorWorkspace } from '@/screens/workspace/creator-workspace';
import { ModerationWorkspace } from '@/screens/workspace/moderation-workspace';
import { apiRequest, webBaseUrl } from '@/services/api-client';
import { colors, spacing } from '@/theme';

type Workspace = 'moderation' | 'creator';

export default function RoleWorkspace() {
  const { user } = useAuth();
  const [workspace, setWorkspace] = useState<Workspace>('moderation');
  const account = useQuery({
    queryKey: ['account-role', user?.id],
    queryFn: ({ signal }) => apiRequest<{ user: { role: string } }>('/api/auth/me', { signal }),
    enabled: Boolean(user),
    staleTime: 0,
  });

  if (account.isError) return <ScreenError message="Chưa xác nhận được quyền tài khoản." onRetry={() => void account.refetch()} />;
  if (!user || account.isPending) return <ScreenLoading label="Đang kiểm tra quyền tài khoản…" />;
  const role = account.data?.user.role;
  const canModerate = role === 'moderator' || role === 'admin';
  const canCreate = role === 'koc' || role === 'admin';
  const showCreator = canCreate && (!canModerate || workspace === 'creator');

  function openWeb(path: '/admin' | '/koc') {
    void Linking.openURL(webBaseUrl + path).catch(() => {
      Alert.alert('Chưa mở được trang web', 'Hãy kiểm tra kết nối rồi thử lại.');
    });
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      {canModerate && canCreate && <View style={styles.tabs}>
        <AppButton title="Quản trị" variant={showCreator ? 'secondary' : 'primary'} style={styles.tab} onPress={() => setWorkspace('moderation')} />
        <AppButton title="Studio KOC/KOL" variant={showCreator ? 'primary' : 'secondary'} style={styles.tab} onPress={() => setWorkspace('creator')} />
      </View>}
      {showCreator && <CreatorWorkspace userId={user.id} onOpenWeb={() => openWeb('/koc')} />}
      {!showCreator && canModerate && <ModerationWorkspace userId={user.id} isAdmin={role === 'admin'} onOpenWeb={() => openWeb('/admin')} />}
      {!canModerate && !canCreate && <AppText variant="subhead">Không gian này dành cho tài khoản sáng tạo hoặc quản trị.</AppText>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md },
  tabs: { flexDirection: 'row', gap: spacing.sm },
  tab: { flex: 1 },
});
