import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { captureRef, releaseCapture } from 'react-native-view-shot';

import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { FitsyWordmark } from '@/components/fitsy-mark';
import { Notice } from '@/components/notice';
import { QrCode } from '@/components/qr-code';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest, protectedImageSource, webBaseUrl } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialSnapshot } from '@/types/api';
import { usernameHandle } from '../../../src/shared/social/username';
import { t } from '@/i18n';

const THEMES = [
  { id: 'lavender', label: t('Oải hương'), colors: ['#EFEAFF', '#FFE3EC'] as const, ink: '#141A3C' },
  { id: 'sunset', label: t('Hoàng hôn'), colors: ['#FFB38A', '#FF5A6E'] as const, ink: '#FFFFFF' },
  { id: 'night', label: t('Đêm'), colors: ['#141A3C', '#6E4BF2'] as const, ink: '#FFFFFF' },
] as const;

/** Thẻ chia sẻ outfit có khung Fitsy + mã QR mời bạn; chụp thành ảnh rồi mở bảng chia sẻ của máy. */
export default function ShareCardRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const { session } = useAuth();
  const params = useLocalSearchParams<{ uri?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const [theme, setTheme] = useState<(typeof THEMES)[number]>(THEMES[0]);
  const [caption, setCaption] = useState(t('Outfit hôm nay ✨'));
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Khung ảnh theo đúng tỉ lệ ảnh thật để không cắt mất đầu/chân; giới hạn 9:16–5:4 cho thẻ cân đối.
  const [photoRatio, setPhotoRatio] = useState(3 / 4);
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const me = social.data?.me;
  // L29: chỉ dựng mã QR khi đã có mã mời; chưa tải xong /api/social thì chưa cho chia sẻ,
  // tránh thẻ mang QR chỉ dẫn tới trang chủ (bạn bè quét không kết bạn được).
  const inviteLink = me?.inviteCode ? webBaseUrl + '/ban-be?invite=' + encodeURIComponent(me.inviteCode) : null;

  const share = async () => {
    setError(null);
    if (!inviteLink) return;
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
      setError(t('Thiết bị này chưa hỗ trợ chia sẻ ảnh trực tiếp.'));
      return;
    }
    setSharing(true);
    let file: string | null = null;
    try {
      file = await captureRef(cardRef as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 1, result: 'tmpfile' });
      haptic.success();
      await Sharing.shareAsync(file, { mimeType: 'image/png', dialogTitle: t('Chia sẻ outfit'), UTI: 'public.png' });
    } catch {
      setError(t('Chưa tạo được ảnh để chia sẻ. Vui lòng thử lại.'));
    } finally {
      // Android: app nhận có thể còn đang đọc file, để bước dọn lúc đăng xuất xoá.
      if (file && Platform.OS === 'ios') releaseCapture(file);
      setSharing(false);
    }
  };

  return <>
    <Stack.Screen options={{ title: t('Chia sẻ outfit') }}/>
    <KeyboardScrollView contentInsetAdjustmentBehavior="automatic" keyboardShouldPersistTaps="handled" style={{ backgroundColor: colors.background }} contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <Animated.View entering={FadeIn.duration(260)}>
      <View ref={cardRef} collapsable={false} style={{ borderRadius: radius.xl, overflow: 'hidden' }}>
        <LinearGradient colors={theme.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ padding: spacing.lg, gap: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, backgroundColor: 'rgba(255,255,255,0.9)' }}>
              <FitsyWordmark size={22}/>
            </View>
            {me && usernameHandle(me.username) && <AppText style={{ color: theme.ink, fontWeight: '700' }}>{usernameHandle(me.username)}</AppText>}
          </View>
          {uri
            ? <Image source={protectedImageSource(uri, session?.access_token)} style={{ width: '100%', aspectRatio: photoRatio, borderRadius: radius.lg, backgroundColor: 'rgba(255,255,255,0.4)' }} contentFit="contain" transition={180}
                onLoad={({ source }) => { if (source.width > 0 && source.height > 0) setPhotoRatio(Math.min(5 / 4, Math.max(9 / 16, source.width / source.height))); }}/>
            : <AppText style={{ color: theme.ink }}>{t('Không tìm thấy ảnh.')}</AppText>}
          <AppText style={{ color: theme.ink, fontSize: 22, fontWeight: '800' }}>{caption || ' '}</AppText>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ width: 72, height: 72, borderRadius: radius.sm, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.6)' }}>
              {inviteLink && <QrCode value={inviteLink} size={72}/>}
            </View>
            <AppText style={{ flex: 1, color: theme.ink, fontSize: 13, lineHeight: 18 }}>{t('Quét để phối đồ cùng mình trên Fitsy — thử đồ bằng AI ngay trên ảnh của bạn.')}</AppText>
          </View>
        </LinearGradient>
      </View>
      </Animated.View>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {THEMES.map((item) => <Pressable key={item.id} accessibilityRole="radio" accessibilityState={{ selected: item.id === theme.id }} onPress={() => { haptic.select(); setTheme(item); }}
          style={{ flex: 1, gap: 4, alignItems: 'center' }}>
          <LinearGradient colors={item.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: '100%', height: 36, borderRadius: radius.md, borderWidth: 3, borderColor: item.id === theme.id ? brand.accent : 'transparent' }}/>
          <AppText variant="caption">{item.label}</AppText>
        </Pressable>)}
      </View>
      <TextInput
        value={caption}
        onChangeText={setCaption}
        maxLength={40}
        placeholder={t('Viết vài chữ cho outfit')}
        placeholderTextColor={colors.secondaryLabel}
        style={{ minHeight: 48, paddingHorizontal: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16 }}
      />
      {error && <Notice tone="error" text={error} onDismiss={() => setError(null)}/>}
      {!inviteLink && social.error && <Notice tone="error" text={t('Chưa tải được mã mời kết bạn để gắn vào thẻ.')}/>}
      {!inviteLink && social.error && <AppButton title={t('Thử lại')} variant="secondary" loading={social.isFetching} onPress={() => void social.refetch()}/>}
      <AppButton title={t('Chia sẻ ảnh')} icon="link" loading={sharing || (!inviteLink && !social.error && social.isFetching)} disabled={!uri || !inviteLink} onPress={() => void share()}/>
    </KeyboardScrollView>
  </>;
}
