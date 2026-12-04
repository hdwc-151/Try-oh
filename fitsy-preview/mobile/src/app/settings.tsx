import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';

import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { AppIcon } from '@/components/icon';
import { Notice } from '@/components/notice';
import { SettingsLanguage } from '@/components/settings-language';
import { DeleteAccountSettings, SupportSettings } from '@/components/account-actions';
import { PressableScale } from '@/components/pressable-scale';
import { ScreenError, ScreenLoading } from '@/components/screen-state';
import { TextField } from '@/components/text-field';
import { useWardrobeLanguage } from '@/hooks/use-wardrobe-language';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { supabase } from '@/services/supabase';
import { colors, radius, spacing, useBrandColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { findSettings, settingsCopy, type SettingId } from '../../../src/shared/account/settings-directory';

type Feedback = { tone: 'error' | 'success'; text: string } | null;
type InvitePolicy = SocialSnapshot['me']['invitePolicy'];
type Visibility = SocialSnapshot['me']['defaultVisibility'];
type ProfileVisibility = NonNullable<SocialSnapshot['me']['profileVisibility']>;

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function SettingsRoute() {
  const { language } = useWardrobeLanguage();
  const copy = settingsCopy[language];
  const [search, setSearch] = useState('');
  const [entry, setEntry] = useState<SettingId>();
  const form = entry === 'profile' || entry === 'security' || entry === 'visibility' || entry === 'blocked' ? entry : undefined;
  const social = useQuery({
    queryKey: ['social'],
    queryFn: () => apiRequest<SocialSnapshot>('/api/social'),
    enabled: Boolean(form),
  });
  const groups = findSettings(language, search, ['appearance']);
  function open(item: SettingId) {
    if (item === 'policies') { router.push('/policies'); return; }
    if (item === 'plans') { router.push('/plans'); return; }
    setEntry(item);
  }
  return (
    <KeyboardScrollView key={entry ?? 'directory'} contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xxl, gap: spacing.md }}>
      {entry
        ? <AppButton title={copy.back} variant="secondary" onPress={() => setEntry(undefined)}/>
        : <>
          <TextField label={copy.search} value={search} onChangeText={setSearch} maxLength={80} returnKeyType="search"/>
          {groups.map(group => <SettingsCard title={copy.groups[group.id]} key={group.id}>
            {group.items.map(item => <PressableScale key={item} accessibilityRole="button"
              onPress={() => open(item)}
              style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText variant="subhead" style={{ flex: 1 }}>{copy.items[item]}</AppText>
              <AppIcon name="chevronRight" size={16} color={colors.secondaryLabel}/>
            </PressableScale>)}
          </SettingsCard>)}
          {groups.length === 0 && <AppText accessibilityLiveRegion="polite" variant="subhead">{copy.noResults}</AppText>}
        </>}
      {form && (social.data
        ? <SettingsContent key={form} snapshot={social.data} entry={form}/>
        : <View style={{ minHeight: 200 }}>
            {social.error
              ? <ScreenError message={errorMessage(social.error, copy.title)} onRetry={() => void social.refetch()}/>
              : <ScreenLoading variant="cards" label={copy.title + '…'}/>}
          </View>)}
      {entry === 'support' && <SupportSettings expandedByDefault/>}
      {(!entry || entry === 'language') && <SettingsLanguage/>}
    </KeyboardScrollView>
  );
}

function SettingsContent({ snapshot, entry }: {
  snapshot: SocialSnapshot;
  entry: 'profile' | 'security' | 'visibility' | 'blocked';
}) {
  const auth = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const brand = useBrandColors();
  const queryClient = useQueryClient();
  const metadata = auth.user?.user_metadata ?? {};
  const [displayName, setDisplayName] = useState(String(metadata.display_name ?? metadata.full_name ?? metadata.name ?? snapshot.me.name ?? ''));
  // Tài khoản chỉ đăng nhập bằng Google chưa có mật khẩu, nên không đổi email/mật khẩu bằng "mật khẩu hiện tại" được.
  const providers: unknown = auth.user?.app_metadata.providers ?? [auth.user?.app_metadata.provider];
  const hasPassword = Array.isArray(providers) && providers.includes('email');
  const [username, setUsername] = useState(snapshot.me.username);
  const [birthDate, setBirthDate] = useState(snapshot.me.birthDate ?? '');
  const [invitePolicy, setInvitePolicy] = useState<InvitePolicy>(snapshot.me.invitePolicy);
  const [defaultVisibility, setDefaultVisibility] = useState<Visibility>(snapshot.me.defaultVisibility);
  const [profileVisibility, setProfileVisibility] = useState<ProfileVisibility>(snapshot.me.profileVisibility ?? 'friends');
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountFeedback, setAccountFeedback] = useState<Feedback>(null);
  const [emailFeedback, setEmailFeedback] = useState<Feedback>(null);
  const [passwordFeedback, setPasswordFeedback] = useState<Feedback>(null);
  const [privacyFeedback, setPrivacyFeedback] = useState<Feedback>(null);
  const [showPasswords, setShowPasswords] = useState(false);
  const syncSocialFields = (next: SocialSnapshot) => {
    setUsername(next.me.username);
    setBirthDate(next.me.birthDate ?? '');
    setInvitePolicy(next.me.invitePolicy);
    setDefaultVisibility(next.me.defaultVisibility);
    setProfileVisibility(next.me.profileVisibility ?? 'friends');
  };

  const updateName = useMutation({
    mutationFn: () => apiRequest('/api/auth/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName: displayName.trim() }),
    }),
    onSuccess: async () => {
      await supabase.auth.refreshSession();
      setAccountFeedback({ tone: 'success', text: 'Đã cập nhật tên hiển thị.' });
      void queryClient.invalidateQueries({ queryKey: ['social'] });
    },
    onError: (error) => setAccountFeedback({ tone: 'error', text: errorMessage(error, 'Không thể cập nhật tên.') }),
  });

  const saveSocialProfile = useMutation({
    mutationFn: () => apiRequest<SocialSnapshot>('/api/social/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: username.trim().toLowerCase(),
        birthDate: snapshot.me.birthDate ?? (birthDate || null),
        invitePolicy,
        defaultVisibility,
        profileVisibility,
      }),
    }),
    onSuccess: (next) => {
      queryClient.setQueryData(['social'], next);
      syncSocialFields(next);
      setAccountFeedback({ tone: 'success', text: 'Đã lưu thông tin cá nhân.' });
    },
    onError: (error) => setAccountFeedback({ tone: 'error', text: errorMessage(error, 'Không thể lưu thông tin.') }),
  });

  const changeEmail = useMutation({
    mutationFn: () => apiRequest('/api/auth/change-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ newEmail: newEmail.trim(), password: emailPassword }),
    }),
    onSuccess: async () => {
      await supabase.auth.refreshSession();
      setNewEmail('');
      setEmailPassword('');
      setEmailFeedback({ tone: 'success', text: 'Yêu cầu đổi email đã được ghi nhận. Hãy xác minh email mới nếu được yêu cầu.' });
    },
    onError: (error) => setEmailFeedback({ tone: 'error', text: errorMessage(error, 'Không thể đổi email.') }),
  });

  const changePassword = useMutation({
    mutationFn: () => apiRequest('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordFeedback({ tone: 'success', text: 'Đổi mật khẩu thành công.' });
    },
    onError: (error) => setPasswordFeedback({ tone: 'error', text: errorMessage(error, 'Không thể đổi mật khẩu.') }),
  });

  const savePrivacy = useMutation({
    mutationFn: () => apiRequest<SocialSnapshot>('/api/social/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: snapshot.me.username,
        birthDate: snapshot.me.birthDate,
        invitePolicy,
        defaultVisibility,
        profileVisibility,
      }),
    }),
    onSuccess: (next) => {
      queryClient.setQueryData(['social'], next);
      syncSocialFields(next);
      setPrivacyFeedback({ tone: 'success', text: 'Đã lưu quyền riêng tư.' });
    },
    onError: (error) => setPrivacyFeedback({ tone: 'error', text: errorMessage(error, 'Không thể lưu quyền riêng tư.') }),
  });

  const unblock = useMutation({
    mutationFn: (targetId: string) => apiRequest<SocialSnapshot>('/api/social/unblock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetId }),
    }),
    onSuccess: (snapshot) => queryClient.setQueryData(['social'], snapshot),
    onError: (error) => setPrivacyFeedback({ tone: 'error', text: errorMessage(error, 'Không thể bỏ chặn.') }),
  });

  const nameValid = displayName.trim().length >= 2 && displayName.trim().length <= 50;
  const socialValid = /^[a-z0-9_]{3,40}$/.test(username.trim().toLowerCase());
  const emailValid = emailPattern.test(newEmail.trim()) && newEmail.trim().length <= 254 && emailPassword.length > 0;
  const passwordValid = currentPassword.length > 0 && newPassword.length >= 8 && newPassword.length <= 128 && newPassword === confirmPassword;

  return (
    <>
      {entry === 'profile' && <SettingsCard title="Hồ sơ">
        <TextField label="Tên hiển thị" value={displayName} onChangeText={setDisplayName} maxLength={50} autoCapitalize="words"/>
        <AppButton title="Lưu tên" loading={updateName.isPending} disabled={!nameValid} onPress={() => {
          setAccountFeedback(null);
          updateName.mutate();
        }}/>
        <View style={{ height: 1, backgroundColor: colors.separator }}/>
        <TextField label="Username" value={username} onChangeText={setUsername} maxLength={40} autoCapitalize="none" autoCorrect={false}/>
        <TextField
          label="Ngày sinh (YYYY-MM-DD)"
          value={birthDate}
          onChangeText={setBirthDate}
          maxLength={10}
          editable={!snapshot.me.birthDate}
          placeholder="2000-01-31"
        />
        <AppButton title="Lưu thông tin" variant="secondary" loading={saveSocialProfile.isPending} disabled={!socialValid} onPress={() => {
          setAccountFeedback(null);
          saveSocialProfile.mutate();
        }}/>
        <Message feedback={accountFeedback} onDismiss={() => setAccountFeedback(null)}/>
      </SettingsCard>}

      {entry === 'security' && !hasPassword && <SettingsCard title="Đăng nhập bằng Google">
        <AppText variant="subhead">{`Tài khoản ${auth.user?.email} đăng nhập bằng Google nên không có mật khẩu Fitsy. Email và mật khẩu được quản lý trong tài khoản Google của bạn.`}</AppText>
      </SettingsCard>}

      {entry === 'security' && hasPassword && <SettingsCard title="Địa chỉ email">
        <AppText variant="subhead">{auth.user?.email}</AppText>
        <TextField label="Email mới" value={newEmail} onChangeText={setNewEmail} maxLength={254} keyboardType="email-address" autoCapitalize="none" autoCorrect={false}/>
        <TextField label="Mật khẩu hiện tại" value={emailPassword} onChangeText={setEmailPassword} maxLength={128} secureTextEntry autoCapitalize="none" autoComplete="current-password"/>
        <AppButton title="Đổi email" loading={changeEmail.isPending} disabled={!emailValid} onPress={() => {
          setEmailFeedback(null);
          changeEmail.mutate();
        }}/>
        <Message feedback={emailFeedback} onDismiss={() => setEmailFeedback(null)}/>
      </SettingsCard>}

      {entry === 'security' && hasPassword && <SettingsCard title="Mật khẩu">
        <TextField label="Mật khẩu hiện tại" value={currentPassword} onChangeText={setCurrentPassword} maxLength={128} passwordVisible={showPasswords} onTogglePasswordVisible={() => setShowPasswords((value) => !value)} autoCapitalize="none" autoComplete="current-password"/>
        <TextField label="Mật khẩu mới" value={newPassword} onChangeText={setNewPassword} maxLength={128} passwordVisible={showPasswords} autoCapitalize="none" autoComplete="new-password" placeholder="Tối thiểu 8 ký tự"/>
        <TextField label="Nhập lại mật khẩu" value={confirmPassword} onChangeText={setConfirmPassword} maxLength={128} passwordVisible={showPasswords} autoCapitalize="none" autoComplete="new-password" error={confirmPassword.length > 0 && confirmPassword !== newPassword}/>
        {confirmPassword.length > 0 && confirmPassword !== newPassword && <AppText variant="caption" style={{ color: colors.destructive }}>Mật khẩu nhập lại chưa khớp.</AppText>}
        <AppButton title="Lưu mật khẩu" loading={changePassword.isPending} disabled={!passwordValid} onPress={() => {
          setPasswordFeedback(null);
          changePassword.mutate();
        }}/>
        <Message feedback={passwordFeedback} onDismiss={() => setPasswordFeedback(null)}/>
      </SettingsCard>}

      {entry === 'visibility' && <SettingsCard title="Quyền riêng tư">
        <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>Ai được gửi lời mời?</AppText>
        <ChoiceRow
          value={invitePolicy}
          onChange={setInvitePolicy}
          choices={[
            ['known', 'Bạn chung / mã mời'],
            ['code', 'Chỉ mã mời'],
            ['everyone', 'Mọi người'],
          ]}
        />
        <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>Quyền xem outfit mặc định</AppText>
        <ChoiceRow
          value={defaultVisibility}
          onChange={setDefaultVisibility}
          choices={[
            ['private', 'Chỉ mình tôi'],
            ['friends', 'Bạn bè'],
          ]}
        />
        <AppText variant="caption" style={{ color: colors.label, fontWeight: '700' }}>Ai được xem trang cá nhân?</AppText>
        <ChoiceRow
          value={profileVisibility}
          onChange={setProfileVisibility}
          choices={[
            ['everyone', 'Mọi người'],
            ['friends', 'Bạn bè'],
            ['private', 'Chỉ mình tôi'],
          ]}
        />
        {snapshot.me.creator && <AppText variant="caption">Trang của tài khoản KOL/KOC luôn công khai.</AppText>}
        <AppButton title="Lưu quyền riêng tư" loading={savePrivacy.isPending} onPress={() => {
          setPrivacyFeedback(null);
          savePrivacy.mutate();
        }}/>
        <Message feedback={privacyFeedback} onDismiss={() => setPrivacyFeedback(null)}/>
      </SettingsCard>}

      {entry === 'blocked' && <SettingsCard title="Danh sách đã chặn">
        {snapshot.blocked.length === 0
          ? <AppText variant="subhead">Chưa chặn ai.</AppText>
          : snapshot.blocked.map((person) => (
            <View key={person.id} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <View style={{ flex: 1 }}>
                <AppText variant="headline">{person.name}</AppText>
                <AppText variant="caption">@{person.username}</AppText>
              </View>
              <PressableScale
                accessibilityRole="button"
                accessibilityLabel={'Bỏ chặn ' + person.name}
                disabled={unblock.isPending}
                onPress={() => unblock.mutate(person.id)}
                scaleTo={0.94}
                style={{
                  minWidth: 84,
                  minHeight: 36,
                  alignItems: 'center',
                  justifyContent: 'center',
                  paddingHorizontal: spacing.md,
                  borderWidth: 1,
                  borderColor: colors.separator,
                  borderRadius: radius.full,
                  backgroundColor: colors.surface,
                  opacity: unblock.isPending && unblock.variables !== person.id ? 0.5 : 1,
                }}>
                {unblock.isPending && unblock.variables === person.id
                  ? <ActivityIndicator size="small" color={brand.primary}/>
                  : <AppText selectable={false} variant="caption" style={{ color: brand.primary, fontWeight: '800' }}>Bỏ chặn</AppText>}
              </PressableScale>
            </View>
          ))}
      </SettingsCard>}

      {entry === 'security' && <SettingsCard title="Đăng xuất">
        <AppText variant="subhead">Bạn có thể đăng nhập lại bất cứ lúc nào.</AppText>
        <AppButton
          title="Đăng xuất"
          variant="secondary"
          loading={signingOut}
          onPress={() => Alert.alert('Đăng xuất khỏi Fitsy?', 'Bạn có thể đăng nhập lại bất cứ lúc nào bằng email và mật khẩu.', [
            { text: 'Huỷ', style: 'cancel' },
            { text: 'Đăng xuất', style: 'destructive', onPress: () => {
              setSigningOut(true);
              void auth.signOut().finally(() => setSigningOut(false));
            } },
          ])}
        />
      </SettingsCard>}

      {entry === 'security' && !!auth.session?.user.id && <DeleteAccountSettings key={auth.session.user.id} onDelete={async () => {
        const expectedUserId = auth.session?.user.id;
        if (!expectedUserId) return;
        await apiRequest('/api/auth/account', {
          method: 'DELETE', headers: { 'Content-Type': 'application/json' }, expectedUserId,
          body: JSON.stringify({ confirmation: 'DELETE', expectedUserId }),
        });
        await supabase.auth.signOut({ scope: 'local' });
      }}/>}
    </>
  );
}

function SettingsCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: spacing.md, padding: spacing.lg, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.xl, borderCurve: 'continuous', backgroundColor: colors.surface }}>
      <AppText variant="headline">{title}</AppText>
      {children}
    </View>
  );
}

function ChoiceRow<T extends string>({
  value,
  choices,
  onChange,
}: {
  value: T;
  choices: readonly (readonly [T, string])[];
  onChange: (value: T) => void;
}) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
      {choices.map(([choice, label]) => {
        const selected = value === choice;
        return (
          <PressableScale
            key={choice}
            accessibilityRole="radio"
            accessibilityState={{ selected }}
            onPress={() => onChange(choice)}
            scaleTo={0.95}
            style={{
              paddingHorizontal: spacing.md,
              paddingVertical: 10,
              borderWidth: 1,
              borderColor: selected ? colors.label : colors.separator,
              borderRadius: radius.full,
              backgroundColor: selected ? colors.label : colors.surface,
            }}>
            <AppText selectable={false} variant="caption" style={{ color: selected ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

function Message({ feedback, onDismiss }: { feedback: Feedback; onDismiss: () => void }) {
  if (!feedback) return null;
  return <Notice key={feedback.text} tone={feedback.tone} text={feedback.text} onDismiss={feedback.tone === 'success' ? onDismiss : undefined} autoHideMs={feedback.tone === 'success' ? 4000 : undefined}/>;
}

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}
