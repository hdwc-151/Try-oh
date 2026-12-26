import { useQuery } from '@tanstack/react-query';
import { Redirect } from 'expo-router';
import { type ComponentRef, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Pressable, ScrollView, type TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, LinearTransition } from 'react-native-reanimated';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { FitsyMark, FitsyWordmark } from '@/components/fitsy-mark';
import { Notice } from '@/components/notice';
import { SegmentedControl } from '@/components/segmented-control';
import { TextField } from '@/components/text-field';
import { isEmailNotConfirmedError, useAuth, type SocialProvider } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { radius, shadows, spacing, useColors } from '@/theme';
import { t } from '@/i18n';
import { showDialog } from '@/components/app-dialog';
import { passwordHint, passwordProblem } from '../../../../src/shared/password-rules';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const socialProviderOrder: readonly SocialProvider[] = ['google'];
const socialProviderLabels: Record<SocialProvider, string> = { google: 'Google' };

const contentByMode: Record<AuthMode, { eyebrow: string; title?: string; description?: string }> = {
  login: {
    eyebrow: t('Chào mừng trở lại'),
  },
  register: {
    eyebrow: t('Tạo tài khoản mới'),
  },
  forgot: {
    eyebrow: t('Khôi phục tài khoản'),
    title: t('Quên mật khẩu?'),
    description: t('Nhập email đăng ký, chúng tôi sẽ gửi cho bạn liên kết đặt lại mật khẩu.'),
  },
  reset: {
    eyebrow: t('Bảo mật tài khoản'),
    title: t('Đặt mật khẩu mới'),
  },
};

export function AuthScreen({ initialMode = 'login' }: { initialMode?: AuthMode }) {
  const colors = useColors();
  const auth = useAuth();
  const [selectedMode, setSelectedMode] = useState<AuthMode>(
    initialMode === 'reset' || auth.recoveryMode ? 'reset' : initialMode,
  );
  // Mở lại màn đặt mật khẩu từ liên kết đã dùng (app tải lại khi đổi ngôn ngữ): về đăng nhập/vào app.
  const mode = auth.recoveryMode
    ? 'reset'
    : selectedMode === 'reset' && auth.staleInitialLink ? 'login' : selectedMode;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [socialBusy, setSocialBusy] = useState<SocialProvider | null>(null);
  // Máy chủ quyết định có hiện nút Google không (cần GOOGLE_CLIENT_ID/SECRET). Máy chủ đang ngủ có thể
  // mất tới ~75 giây mới trả lời: trong lúc chờ thì báo đang kết nối, lỗi thì cho thử lại, không để nút biến mất.
  const providers = useQuery({
    queryKey: ['auth-providers'],
    queryFn: () => apiRequest<Partial<Record<SocialProvider, boolean>>>('/api/auth/providers'),
    staleTime: 5 * 60_000,
    // Dùng quy tắc thử lại chung (không thử lại khi hết giờ/mất mạng, để không chờ thêm 75 giây).
  });
  const [resending, setResending] = useState(false);
  const [awaitingConfirmation, setAwaitingConfirmation] = useState(false);
  const [resetRequested, setResetRequested] = useState(false);
  const [code, setCode] = useState('');
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [error, setError] = useState<string | null>(auth.configurationError);
  const [notice, setNotice] = useState<string | null>(null);
  const visibleError = error ?? auth.linkError;
  const enabledProviders = socialProviderOrder.filter(provider => providers.data?.[provider]);
  const emailRef = useRef<ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<ComponentRef<typeof TextInput>>(null);

  // Đang đăng nhập mà mở màn đặt mật khẩu không qua email thì về app; chỉ nán lại khi liên kết đang xử lý hoặc bị lỗi.
  if (auth.session && !(mode === 'reset' && (auth.linkPending || auth.linkError))) {
    return <Redirect href="/(tabs)/home" />;
  }

  const changeMode = (nextMode: AuthMode) => {
    setSelectedMode(nextMode);
    setError(null);
    setNotice(null);
    setAwaitingConfirmation(false);
    setResetRequested(false);
    setCode('');
    setPassword('');
    setConfirmPassword('');
  };

  const leaveRecovery = async (nextMode: 'login' | 'forgot') => {
    // Bỏ dở phiên đặt mật khẩu thì đăng xuất phiên đó. Liên kết lỗi thì phiên đang có (nếu có)
    // không phải phiên đặt mật khẩu, nên giữ nguyên.
    if (auth.recoveryMode) {
      try {
        await auth.signOut();
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t('Không thể đăng xuất.'));
        return;
      }
    }
    auth.finishRecovery();
    changeMode(nextMode);
  };

  const validate = () => {
    const normalizedEmail = email.trim();
    if (!normalizedEmail && mode !== 'reset') return t('Vui lòng nhập email.');
    if (mode !== 'reset' && (!emailPattern.test(normalizedEmail) || normalizedEmail.length > 254)) {
      return t('Email không hợp lệ.');
    }
    if (mode === 'forgot') return null;
    if (!password) return t('Vui lòng nhập mật khẩu.');
    const problem = mode === 'register' || mode === 'reset' ? passwordProblem(password, t) : null;
    if (problem) return problem;
    if ((mode === 'register' || mode === 'reset') && password !== confirmPassword) {
      return t('Mật khẩu nhập lại chưa khớp.');
    }
    if (mode === 'register' && (name.trim().length < 2 || name.trim().length > 50)) {
      return t('Tên hiển thị phải từ 2 đến 50 ký tự.');
    }
    if (mode === 'reset' && !auth.recoveryMode) {
      return t('Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn.');
    }
    return null;
  };

  const submit = async () => {
    if (busy || auth.configurationError) return;
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    if (mode === 'register') setAwaitingConfirmation(false);
    try {
      if (mode === 'login') {
        await auth.signIn(email, password);
      } else if (mode === 'register') {
        const result = await auth.signUp(name, email, password);
        if (result === 'confirmation-required') {
          setAwaitingConfirmation(true);
          setNotice(t('Tài khoản đã được tạo. Hãy kiểm tra email để xác minh trước khi đăng nhập.'));
        }
      } else if (mode === 'forgot') {
        await auth.requestPasswordReset(email);
        setResetRequested(true);
        setNotice(t('Nếu email tồn tại, bạn sẽ nhận được liên kết đặt lại mật khẩu trong ít phút.'));
      } else {
        await auth.resetPassword(password);
        auth.finishRecovery();
        // Như web: lưu xong thì vào app ngay (phiên đặt lại mật khẩu đã là phiên đăng nhập).
        setSelectedMode('login');
        setPassword('');
        setConfirmPassword('');
        showDialog(t('Đã lưu mật khẩu mới.'));
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : t('Không thể xác thực tài khoản.');
      if (isEmailNotConfirmedError(cause)) {
        setAwaitingConfirmation(true);
        setNotice(message);
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  };

  const continueWithProvider = async (provider: SocialProvider) => {
    if (socialBusy || busy) return;
    setSocialBusy(provider);
    setError(null);
    setNotice(null);
    try {
      await auth.signInWithProvider(provider);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể đăng nhập. Vui lòng thử lại.'));
    } finally {
      setSocialBusy(null);
    }
  };

  const verifyCode = async () => {
    if (verifyingCode) return;
    const cleanCode = code.replace(/\s/g, '');
    if (!emailPattern.test(email.trim())) {
      setError(t('Email không hợp lệ.'));
      return;
    }
    if (!/^\d{6,10}$/.test(cleanCode)) {
      setError(t('Nhập đủ các chữ số của mã trong email.'));
      return;
    }
    if (mode !== 'forgot') {
      const problem = password ? passwordProblem(password, t) : t('Vui lòng nhập mật khẩu.');
      if (problem) {
        setError(problem);
        return;
      }
      if (mode === 'register' && password !== confirmPassword) {
        setError(t('Mật khẩu nhập lại chưa khớp.'));
        return;
      }
    }
    setVerifyingCode(true);
    setError(null);
    try {
      await auth.verifyEmailCode(email, cleanCode, mode === 'forgot' ? { type: 'recovery' } : { type: 'signup', password });
      setNotice(null);
      setCode('');
      setResetRequested(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Không thể xác thực tài khoản.'));
    } finally {
      setVerifyingCode(false);
    }
  };

  const resendConfirmation = async () => {
    if (!email.trim() || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    try {
      await auth.resendConfirmation(email);
      setNotice(t('Đã gửi lại email xác minh. Hãy kiểm tra hộp thư và thư rác.'));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('Chưa thể gửi lại email xác minh.'));
    } finally {
      setResending(false);
    }
  };

  const content = contentByMode[mode];
  const submitLabel = mode === 'login'
    ? t('Đăng nhập')
    : mode === 'register'
      ? t('Tạo tài khoản')
      : mode === 'forgot'
        ? t('Gửi liên kết đặt lại')
        : t('Lưu mật khẩu mới');

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.background }}
      behavior="padding">
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          alignItems: 'center',
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.xl,
          backgroundColor: colors.background,
        }}>
        <View style={{ width: '100%', maxWidth: 520, gap: spacing.lg }}>
          <Animated.View entering={FadeInDown.duration(380)} style={{ alignItems: 'center', gap: spacing.md }}>
            <FitsyMark size={64} />
            <FitsyWordmark size={32} />
          </Animated.View>

          <Animated.View entering={FadeInDown.duration(380).delay(80)} layout={LinearTransition.duration(220)} style={{
            gap: spacing.md,
            padding: spacing.lg,
            borderWidth: 1,
            borderColor: colors.separator,
            borderRadius: radius.xl,
            borderCurve: 'continuous',
            backgroundColor: colors.surface,
            boxShadow: shadows.raised,
          }}>
            {(mode === 'login' || mode === 'register') && (
              <SegmentedControl
                options={[{ value: 'login', label: t('Đăng nhập') }, { value: 'register', label: t('Đăng ký') }]}
                value={mode}
                onChange={changeMode}
                stretch
                trackColor={colors.groupedBackground}
                indicatorColor={colors.surface}
                activeColor={colors.label}
                inactiveColor={colors.secondaryLabel}
                indicatorStyle={{ boxShadow: '0 1px 4px rgba(20, 26, 60, 0.12)' }}
              />
            )}

            {(mode === 'forgot' || mode === 'reset') && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void leaveRecovery('login')}
                style={({ pressed }) => ({ alignSelf: 'flex-start', opacity: pressed ? 0.6 : 1 })}>
                <AppText variant="subhead" style={{ color: colors.label, fontWeight: '700' }}>{t('← Quay lại đăng nhập')}</AppText>
              </Pressable>
            )}

            <Animated.View key={mode} entering={FadeIn.duration(220)} style={{ gap: spacing.md }}>
            <View style={{ gap: spacing.xs }}>
              <AppText variant="caption" style={{ color: colors.success, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1.4 }}>
                {content.eyebrow}
              </AppText>
              {content.title ? <AppText variant="title">{content.title}</AppText> : null}
              {content.description ? <AppText variant="subhead">{content.description}</AppText> : null}
              {auth.recoveryEmail ? <AppText variant="subhead">{t('Tài khoản: {0}', auth.recoveryEmail)}</AppText> : null}
            </View>

            {mode === 'register' && (
              <TextField
                label={t('Tên hiển thị')}
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                autoComplete="name"
                textContentType="name"
                placeholder={t('Tên của bạn')}
                maxLength={50}
                returnKeyType="next"
                submitBehavior="submit"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
            )}

            {mode !== 'reset' && (
              <TextField
                ref={emailRef}
                label="Email"
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                placeholder="email@example.com"
                maxLength={254}
                returnKeyType={mode === 'forgot' ? 'send' : 'next'}
                submitBehavior={mode === 'forgot' ? 'blurAndSubmit' : 'submit'}
                onSubmitEditing={() => { if (mode === 'forgot') void submit(); else passwordRef.current?.focus(); }}
              />
            )}

            {mode !== 'forgot' && (
              <TextField
                ref={passwordRef}
                label={mode === 'reset' ? t('Mật khẩu mới') : t('Mật khẩu')}
                value={password}
                onChangeText={setPassword}
                passwordVisible={showPassword}
                onTogglePasswordVisible={() => setShowPassword((current) => !current)}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={128}
                hint={mode === 'login' ? undefined : passwordHint(password, t)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                textContentType={mode === 'login' ? 'password' : 'newPassword'}
                returnKeyType={mode === 'login' ? 'go' : 'next'}
                submitBehavior={mode === 'login' ? 'blurAndSubmit' : 'submit'}
                onSubmitEditing={() => { if (mode === 'login') void submit(); else confirmRef.current?.focus(); }}
              />
            )}

            {mode === 'login' && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void leaveRecovery('forgot')}
                style={({ pressed }) => ({ alignSelf: 'flex-end', opacity: pressed ? 0.6 : 1 })}>
                <AppText variant="subhead" style={{ color: colors.success, fontWeight: '700' }}>{t('Quên mật khẩu?')}</AppText>
              </Pressable>
            )}

            {(mode === 'register' || mode === 'reset') && (
              <TextField
                ref={confirmRef}
                label={t('Nhập lại mật khẩu')}
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                passwordVisible={showPassword}
                onTogglePasswordVisible={() => setShowPassword((current) => !current)}
                autoCapitalize="none"
                autoCorrect={false}
                maxLength={128}
                autoComplete="new-password"
                textContentType="newPassword"
                returnKeyType="go"
                submitBehavior="blurAndSubmit"
                onSubmitEditing={() => void submit()}
              />
            )}
            </Animated.View>

            {visibleError && <Notice tone="error" text={visibleError} />}
            {notice && <Notice tone="success" text={notice} />}

            <AppButton
              title={submitLabel}
              loading={busy}
              disabled={Boolean(auth.configurationError)}
              onPress={() => void submit()}
            />

            {((awaitingConfirmation && (mode === 'login' || mode === 'register')) || (resetRequested && mode === 'forgot')) && (
              <View style={{ gap: spacing.sm }}>
                <TextField
                  label={t('Mã trong email')}
                  value={code}
                  onChangeText={(text) => setCode(text.replace(/[^\d ]/g, ''))}
                  keyboardType="number-pad"
                  autoComplete="one-time-code"
                  textContentType="oneTimeCode"
                  maxLength={14}
                />
                <AppText variant="caption">{t('Bấm liên kết trong email, hoặc nhập mã ở đây. Chưa thấy thư thì xem mục Thư rác, rồi gửi lại sau một phút.')}</AppText>
                {mode === 'register' && <AppText variant="caption">{t('Nếu email này đã có tài khoản, bạn sẽ không nhận được thư mới. Hãy đăng nhập hoặc chọn Quên mật khẩu.')}</AppText>}
                <AppButton title={t('Xác nhận mã')} loading={verifyingCode} disabled={!code.trim()} onPress={() => void verifyCode()}/>
              </View>
            )}

            {(mode === 'login' || mode === 'register') && providers.data === undefined && (
              (providers.isError && !providers.isFetching) || providers.fetchStatus === 'paused'
                ? <Pressable
                  accessibilityRole="button"
                  onPress={() => void providers.refetch()}
                  style={({ pressed }) => ({ alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
                  <AppText variant="subhead" style={{ color: colors.success, fontWeight: '700', textAlign: 'center' }}>{t('Không tải được đăng nhập bằng Google. Thử lại')}</AppText>
                </Pressable>
                : <View accessibilityRole="progressbar" accessibilityLabel={t('Đang kết nối máy chủ…')} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm }}>
                  <ActivityIndicator size="small" color={colors.secondaryLabel}/>
                  <AppText variant="caption">{t('Đang kết nối máy chủ…')}</AppText>
                </View>
            )}

            {enabledProviders.length > 0 && (mode === 'login' || mode === 'register') && <>
              <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                <View style={{ flex: 1, height: 1, backgroundColor: colors.separator }}/>
                <AppText variant="caption">{t('hoặc')}</AppText>
                <View style={{ flex: 1, height: 1, backgroundColor: colors.separator }}/>
              </View>
              {enabledProviders.map(provider => (
                <AppButton
                  key={provider}
                  title={t('Tiếp tục với {0}', socialProviderLabels[provider])}
                  variant="secondary"
                  loading={socialBusy === provider}
                  loadingTitle={t('Đang mở {0}…', socialProviderLabels[provider])}
                  disabled={busy || socialBusy !== null || Boolean(auth.configurationError)}
                  onPress={() => void continueWithProvider(provider)}
                />
              ))}
            </>}

            {awaitingConfirmation && (mode === 'login' || mode === 'register') && (
              <AppButton
                title={t('Gửi lại email xác minh')}
                loading={resending}
                variant="secondary"
                onPress={() => void resendConfirmation()}
              />
            )}

            {mode === 'reset' && !auth.recoveryMode && (
              <Pressable
                accessibilityRole="button"
                onPress={() => void leaveRecovery('forgot')}
                style={({ pressed }) => ({ alignItems: 'center', opacity: pressed ? 0.6 : 1 })}>
                <AppText variant="subhead" style={{ color: colors.success, fontWeight: '700' }}>{t('Yêu cầu liên kết mới')}</AppText>
              </Pressable>
            )}
          </Animated.View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
