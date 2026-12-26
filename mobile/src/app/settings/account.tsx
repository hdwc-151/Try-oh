import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { OfflineNotice } from '@/components/offline-notice';
import { ScreenError, ScreenLoading, ScreenOffline } from '@/components/screen-state';
import { errorMessage, type Feedback, FeedbackMessage, SettingsCard, SettingsScreen } from '@/components/settings-ui';
import { TextField } from '@/components/text-field';
import { useHasPassword } from '@/hooks/use-has-password';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { supabase } from '@/services/supabase';
import { useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';
import { storeSocialSnapshot } from '@/services/social-cache';
import { passwordHint, passwordProblem } from '../../../../src/shared/password-rules';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function AccountSettingsRoute() {
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  if (social.error && social.data === undefined) return <ScreenError message={errorMessage(social.error, t('Không thể tải tài khoản.'))} onRetry={() => void social.refetch()}/>;
  // Mất mạng thì React Query tạm dừng lượt tải: báo ngoại tuyến thay vì khung tải quay mãi.
  if (social.data === undefined && social.fetchStatus === 'paused') return <ScreenOffline onRetry={() => void social.refetch()}/>;
  if (social.data === undefined) return <ScreenLoading variant="cards" label={t('Đang tải tài khoản…')}/>;
  return <SettingsScreen>
    <OfflineNotice/>
    <ProfileCard snapshot={social.data}/>
    <LoginCards/>
  </SettingsScreen>;
}

function ProfileCard({ snapshot }: { snapshot: SocialSnapshot }) {
  const colors = useColors();
  const auth = useAuth();
  const queryClient = useQueryClient();
  const metadata = auth.user?.user_metadata ?? {};
  const [displayName, setDisplayName] = useState(String(metadata.display_name ?? metadata.full_name ?? metadata.name ?? snapshot.me.name ?? ''));
  const [username, setUsername] = useState(snapshot.me.username);
  const [birthDate, setBirthDate] = useState(snapshot.me.birthDate ?? '');
  const [feedback, setFeedback] = useState<Feedback>(null);

  const updateName = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: () => apiRequest('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: displayName.trim() }),
    }),
    onSuccess: async () => {
      await supabase.auth.refreshSession();
      setFeedback({ tone: 'success', text: t('Đã cập nhật tên hiển thị.') });
      void queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không thể cập nhật tên.')) }),
  });

  const saveProfile = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: () => apiRequest<SocialSnapshot>('/api/social/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username.trim().toLowerCase(),
        birthDate: snapshot.me.birthDate ?? (birthDate || null),
        // Chỉ lưu hồ sơ: gửi lại quyền riêng tư đang lưu trên máy chủ.
        invitePolicy: snapshot.me.invitePolicy,
        defaultVisibility: snapshot.me.defaultVisibility,
        profileVisibility: snapshot.me.profileVisibility ?? 'friends',
      }),
    }),
    onSuccess: (next) => {
      void storeSocialSnapshot(queryClient, next);
      setUsername(next.me.username);
      setBirthDate(next.me.birthDate ?? '');
      setFeedback({ tone: 'success', text: t('Đã lưu thông tin cá nhân.') });
    },
    onError: (error) => setFeedback({ tone: 'error', text: errorMessage(error, t('Không thể lưu thông tin.')) }),
  });

  const nameValid = displayName.trim().length >= 2 && displayName.trim().length <= 50;
  const birthDateLocked = Boolean(snapshot.me.birthDate);
  const birthDateError = !birthDateLocked && birthDate.length > 0 && !isValidBirthDate(birthDate);
  const profileValid = /^[a-z0-9_]{3,40}$/.test(username.trim().toLowerCase()) && !birthDateError;

  return <SettingsCard title={t('Hồ sơ')}>
    <TextField label={t('Tên hiển thị')} value={displayName} onChangeText={setDisplayName} maxLength={50} autoCapitalize="words"/>
    <AppButton title={t('Lưu tên')} loading={updateName.isPending} disabled={!nameValid} onPress={() => {
      setFeedback(null);
      updateName.mutate();
    }}/>
    <View style={{ height: 1, backgroundColor: colors.separator }}/>
    <TextField label="Username" value={username} onChangeText={setUsername} maxLength={40} autoCapitalize="none" autoCorrect={false}/>
    <TextField
      label={t('Ngày sinh (YYYY-MM-DD)')}
      value={birthDate}
      onChangeText={(text) => setBirthDate(formatBirthDateInput(text))}
      maxLength={10}
      keyboardType="number-pad"
      editable={!birthDateLocked}
      placeholder="2000-01-31"
      error={birthDateError}
    />
    <AppText variant="caption" style={birthDateError ? { color: colors.destructive } : undefined}>
      {birthDateLocked
        ? t('Ngày sinh đã lưu và không đổi được nữa.')
        : birthDateError
          ? t('Ngày sinh không hợp lệ. Nhập đúng dạng năm-tháng-ngày, ví dụ 2000-01-31.')
          : t('Chỉ đặt được một lần, sau khi lưu sẽ không sửa được.')}
    </AppText>
    <AppButton title={t('Lưu thông tin')} variant="secondary" loading={saveProfile.isPending} disabled={!profileValid} onPress={() => {
      setFeedback(null);
      saveProfile.mutate();
    }}/>
    <FeedbackMessage feedback={feedback} onDismiss={() => setFeedback(null)}/>
  </SettingsCard>;
}

function LoginCards() {
  const colors = useColors();
  const auth = useAuth();
  const hasPassword = useHasPassword();
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<Feedback>(null);
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null);

  const changeEmail = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: () => apiRequest<{ pending?: boolean }>('/api/auth/change-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newEmail: newEmail.trim(), password: emailPassword }),
    }),
    onSuccess: async ({ pending }) => {
      await supabase.auth.refreshSession();
      const requested = newEmail.trim();
      setNewEmail('');
      setEmailPassword('');
      setEmailFeedback({ tone: 'success', text: pending ? t('Đã gửi email xác nhận tới {0}. Email chỉ đổi sau khi bạn bấm liên kết trong thư. Nếu hộp thư cũ cũng nhận được thư thì cần xác nhận ở cả hai.', requested) : t('Đã cập nhật địa chỉ email.') });
    },
    onError: (error) => setEmailFeedback({ tone: 'error', text: errorMessage(error, t('Không thể đổi email.')) }),
  });

  const changePassword = useMutation({
    // Mất mạng thì báo lỗi ngay, không tạm dừng rồi tự gửi lại khi có mạng.
    networkMode: 'always',
    mutationFn: () => apiRequest('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ tone: 'success', text: t('Đổi mật khẩu thành công.') });
    },
    onError: (error) => setPasswordFeedback({ tone: 'error', text: errorMessage(error, t('Không thể đổi mật khẩu.')) }),
  });

  if (!hasPassword) {
    return <SettingsCard title={t('Đăng nhập bằng Google')}>
      <AppText variant="subhead">{t('Tài khoản {0} đăng nhập bằng Google nên không có mật khẩu Fitsy. Email và mật khẩu được quản lý trong tài khoản Google của bạn.', auth.user?.email)}</AppText>
    </SettingsCard>;
  }

  const emailValid = emailPattern.test(newEmail.trim()) && newEmail.trim().length <= 254 && emailPassword.length > 0;
  const mismatch = confirmPassword.length > 0 && confirmPassword !== newPassword;
  const passwordValid = currentPassword.length > 0 && !passwordProblem(newPassword, t) && newPassword === confirmPassword;

  return <>
    <SettingsCard title={t('Địa chỉ email')}>
      <AppText variant="subhead">{auth.user?.email}</AppText>
      <TextField label={t('Email mới')} value={newEmail} onChangeText={setNewEmail} maxLength={254} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}/>
      <TextField label={t('Mật khẩu hiện tại')} value={emailPassword} onChangeText={setEmailPassword} maxLength={128} secureTextEntry autoCapitalize="none" autoComplete="current-password"/>
      <AppButton title={t('Đổi email')} loading={changeEmail.isPending} disabled={!emailValid} onPress={() => {
        setEmailFeedback(null);
        changeEmail.mutate();
      }}/>
      <FeedbackMessage feedback={emailFeedback} onDismiss={() => setEmailFeedback(null)}/>
    </SettingsCard>

    <SettingsCard title={t('Mật khẩu')}>
      <TextField label={t('Mật khẩu hiện tại')} value={currentPassword} onChangeText={setCurrentPassword} maxLength={128} passwordVisible={showPasswords} onTogglePasswordVisible={() => setShowPasswords((value) => !value)} autoCapitalize="none" autoComplete="current-password"/>
      <TextField label={t('Mật khẩu mới')} value={newPassword} onChangeText={setNewPassword} maxLength={128} passwordVisible={showPasswords} autoCapitalize="none" autoComplete="new-password" hint={passwordHint(newPassword, t)}/>
      <TextField label={t('Nhập lại mật khẩu')} value={confirmPassword} onChangeText={setConfirmPassword} maxLength={128} passwordVisible={showPasswords} autoCapitalize="none" autoComplete="new-password" error={mismatch}/>
      {mismatch && <AppText variant="caption" style={{ color: colors.destructive }}>{t('Mật khẩu nhập lại chưa khớp.')}</AppText>}
      <AppButton title={t('Lưu mật khẩu')} loading={changePassword.isPending} disabled={!passwordValid} onPress={() => {
        setPasswordFeedback(null);
        changePassword.mutate();
      }}/>
      <FeedbackMessage feedback={passwordFeedback} onDismiss={() => setPasswordFeedback(null)}/>
    </SettingsCard>
  </>;
}

/** Tự chèn dấu gạch khi gõ số: 20000131 → 2000-01-31. */
function formatBirthDateInput(text: string) {
  const digits = text.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6, 8)].filter(Boolean).join('-');
}

/** Giống kiểm tra ở máy chủ: đúng dạng, là ngày có thật, từ 1900 đến hôm nay. */
function isValidBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return false;
  return new Date(time).toISOString().slice(0, 10) === value && time <= Date.now() && time >= Date.parse('1900-01-01');
}
