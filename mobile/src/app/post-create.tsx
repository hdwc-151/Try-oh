import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, Stack } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { GuideScope, GuideTarget } from '@/components/guide/guide-target';
import { AppIcon } from '@/components/icon';
import { KeyboardScrollView } from '@/components/keyboard-scroll-view';
import { Notice } from '@/components/notice';
import { PressableScale } from '@/components/pressable-scale';
import { SavedOutfitPhotosSheet } from '@/components/saved-outfit-photos';
import { SegmentedControl } from '@/components/segmented-control';
import { useIsKoc } from '@/hooks/use-account-role';
import { useAuth } from '@/providers/auth-provider';
import { apiRequest } from '@/services/api-client';
import { haptic } from '@/services/haptics';
import { imageUploadFile, shrinkForUpload } from '@/services/image-upload';
import { startPublishing } from '@/services/publish-queue';
import { radius, spacing, useBrandColors, useColors } from '@/theme';
import type { SocialGroup, SocialPerson, SocialSnapshot } from '@/types/api';
import { t } from '@/i18n';

const MAX_IMAGES = 3;
type Kind = 'post' | 'poll';
type Visibility = 'private' | 'friends' | 'groups';
/** Máy chủ gửi kèm thành viên nhóm (FriendGroup); kiểu chung của app chưa khai báo trường này. */
type GroupWithMembers = SocialGroup & { members?: SocialPerson[] };
const KIND_OPTIONS = [
  { value: 'post', label: t('Đăng ảnh') },
  { value: 'poll', label: t('Tạo bình chọn') },
] as const satisfies readonly { value: Kind; label: string }[];
const VISIBILITY_LABEL: Record<Visibility, string> = { private: t('Chỉ mình tôi'), friends: t('Bạn bè'), groups: t('Nhóm') };
const POLL_HOURS = [1, 2, 3, 6, 12, 24] as const;

/**
 * Đăng 1–3 ảnh outfit lên bảng tin, hoặc tạo bình chọn bằng 2–3 ảnh (như PostComposer trên web).
 * Ảnh được thu nhỏ ngay khi chọn rồi mới kiểm dung lượng; máy chủ nén tiếp.
 * Bấm đăng thì màn đóng ngay, bài gửi ở nền (publish-queue) và PublishStatus báo khi xong.
 */
export default function PostCreateRoute() {
  const colors = useColors();
  const brand = useBrandColors();
  const isKoc = useIsKoc();
  const { user } = useAuth();
  const social = useQuery({ queryKey: ['social'], queryFn: () => apiRequest<SocialSnapshot>('/api/social') });
  const [assets, setAssets] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [kind, setKind] = useState<Kind>('post');
  const [caption, setCaption] = useState('');
  const [hours, setHours] = useState<number>(24);
  // Chưa chọn thì theo quyền mặc định trong Cài đặt; snapshot chưa tải thì "Chỉ mình tôi" như web.
  const [chosenVisibility, setChosenVisibility] = useState<Visibility | null>(null);
  const [groupIds, setGroupIds] = useState<string[]>([]);
  const [pickError, setPickError] = useState('');
  const [formError, setFormError] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; };
  }, []);

  const groups: GroupWithMembers[] = social.data?.groups ?? [];
  const defaultVisibility: Visibility = social.data?.me.defaultVisibility ?? 'private';
  const wanted = chosenVisibility ?? defaultVisibility;
  // Bình chọn không có "Chỉ mình tôi"; không có nhóm thì không có "Nhóm".
  const visibilityValues: Visibility[] = [
    ...(kind === 'post' ? ['private' as const] : []),
    'friends',
    ...(groups.length > 0 || wanted === 'groups' ? ['groups' as const] : []),
  ];
  const visibility: Visibility = visibilityValues.includes(wanted) ? wanted : 'friends';
  const visibilityOptions = visibilityValues.map((value) => ({ value, label: VISIBILITY_LABEL[value] }));

  const pick = async () => {
    setPickError('');
    setFormError('');
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.9,
        allowsMultipleSelection: true,
        selectionLimit: MAX_IMAGES - assets.length,
      });
    } catch {
      setPickError(t('Không thể mở thư viện ảnh.'));
      return;
    }
    if (result.canceled) return;
    setPreparing(true);
    try {
      // Thu nhỏ (và đổi HEIC sang JPEG) trước, rồi mới kiểm định dạng và dung lượng 10 MB.
      const prepared = await Promise.all(result.assets.slice(0, MAX_IMAGES - assets.length).map((asset) => shrinkForUpload(asset)));
      if (!mountedRef.current) return;
      const usable: ImagePicker.ImagePickerAsset[] = [];
      let firstError = '';
      for (const asset of prepared) {
        try {
          imageUploadFile(asset, 'outfit.jpg');
          usable.push(asset);
        } catch (error) {
          if (!firstError) firstError = error instanceof Error ? error.message : t('Không thể đọc ảnh.');
        }
      }
      if (firstError) setPickError(firstError);
      setAssets((current) => [...current, ...usable].slice(0, MAX_IMAGES));
    } finally {
      if (mountedRef.current) setPreparing(false);
    }
  };

  const removeAsset = (index: number) => {
    haptic.select();
    setAssets((current) => current.filter((_, position) => position !== index));
    setFormError('');
  };

  const changeKind = (next: Kind) => {
    setKind(next);
    setFormError('');
  };

  const submit = () => {
    if (isKoc || !user) return;
    if (!assets.length || (kind === 'poll' && assets.length < 2)) {
      setFormError(kind === 'poll' ? t('Bình chọn cần 2–3 ảnh.') : t('Hãy chọn ít nhất một ảnh.'));
      return;
    }
    if (visibility === 'groups' && !groupIds.length) { setFormError(t('Hãy chọn ít nhất một nhóm.')); return; }
    if (kind === 'poll') {
      const me = social.data?.me.id;
      const chosenGroups = groups.filter((group) => groupIds.includes(group.id));
      const knowsMembers = chosenGroups.every((group) => Array.isArray(group.members));
      const recipients = visibility === 'groups'
        ? (knowsMembers ? chosenGroups.flatMap((group) => group.members ?? []).filter((person) => person.id !== me).length : 1)
        : social.data ? social.data.friends.length : 1;
      if (!recipients) { setFormError(t('Bạn cần có bạn bè hoặc thành viên nhóm để tạo bình chọn.')); return; }
    }
    setFormError('');
    startPublishing(user.id, {
      kind,
      photos: assets,
      fields: {
        [kind === 'poll' ? 'title' : 'caption']: caption.trim(),
        visibility,
        groupIds: JSON.stringify(visibility === 'groups' ? groupIds : []),
        // Bình chọn gửi bạn bè: để trống thì máy chủ gửi cho mọi bạn bè hiện tại; nhóm thì máy chủ tự lấy thành viên.
        recipientIds: '[]',
        hours: String(hours),
      },
    });
    haptic.light();
    router.back();
  };

  if (isKoc) {
    return <>
      <Stack.Screen options={{ title: t('Đăng ảnh') }}/>
      <View style={{ flex: 1, padding: spacing.md, backgroundColor: colors.background }}>
        <Notice tone="error" text={t('Tài khoản KOL/KOC không dùng được tính năng này.')}/>
      </View>
    </>;
  }

  return <GuideScope>
    <Stack.Screen options={{ title: kind === 'poll' ? t('Tạo bình chọn') : t('Đăng ảnh') }}/>
    <KeyboardScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxl }}>
      <SegmentedControl options={KIND_OPTIONS} value={kind} onChange={changeKind} stretch/>
      {assets.length > 0 && <View style={{ flexDirection: 'row', gap: spacing.xs, width: '100%' }}>
        {assets.map((asset, index) => <View key={asset.uri} style={{ flex: 1 }}>
          <Image
            accessibilityLabel={t('Ảnh outfit {0}', index + 1)}
            source={{ uri: asset.uri }}
            style={{ width: '100%', aspectRatio: 3 / 4, borderRadius: radius.md }}
            contentFit="cover"/>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Bỏ ảnh outfit {0}', index + 1)}
            hitSlop={8}
            onPress={() => removeAsset(index)}
            style={{ position: 'absolute', top: 6, right: 6, width: 30, height: 30, borderRadius: radius.full, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0, 0, 0, 0.6)' }}>
            <AppIcon name="close" size={16} color={colors.onBrand}/>
          </Pressable>
        </View>)}
      </View>}
      {assets.length < MAX_IMAGES && <GuideTarget id={assets.length === 0 && !preparing && !savedOpen ? 'post-pick' : undefined} style={{ gap: spacing.sm }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={assets.length ? t('Thêm ảnh ({0}/3)', assets.length) : t('Chọn 1–3 ảnh outfit')}
        accessibilityState={{ busy: preparing, disabled: preparing }}
        disabled={preparing}
        onPress={() => void pick()}
        style={{ minHeight: assets.length ? 72 : 180, padding: spacing.sm, borderRadius: radius.xl, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.separator, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' }}>
        {preparing
          ? <ActivityIndicator color={brand.primary}/>
          : <View style={{ alignItems: 'center', gap: spacing.xs }}>
              <AppIcon name="gallery" size={28} color={brand.primary}/>
              <AppText variant="headline">{assets.length ? t('Thêm ảnh ({0}/3)', assets.length) : t('Chọn 1–3 ảnh outfit')}</AppText>
            </View>}
      </Pressable>
      <AppButton title={t('Chọn từ bộ đã lưu')} icon="hanger" variant="secondary" disabled={preparing} onPress={() => { setPickError(''); setFormError(''); setSavedOpen(true); }}/>
      </GuideTarget>}
      {pickError ? <Notice tone="error" text={pickError}/> : null}
      <TextInput
        accessibilityLabel={kind === 'poll' ? t('Câu hỏi') : t('Nội dung')}
        value={caption}
        onChangeText={setCaption}
        maxLength={kind === 'poll' ? 120 : 500}
        multiline
        placeholder={kind === 'poll' ? t('Mình nên chọn bộ nào?') : t('Viết vài dòng về outfit…')}
        placeholderTextColor={colors.secondaryLabel}
        style={{ minHeight: 88, padding: spacing.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.separator, backgroundColor: colors.surface, color: colors.label, fontSize: 16, textAlignVertical: 'top' }}/>
      <GuideTarget id={assets.length > 0 ? 'post-visibility' : undefined} style={{ gap: spacing.xs }}>
        <AppText variant="subhead">{t('Quyền riêng tư')}</AppText>
        <SegmentedControl options={visibilityOptions} value={visibility} onChange={(next) => { setChosenVisibility(next); setFormError(''); }} stretch/>
        {visibility === 'groups' && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs }}>
          {groups.map((group) => <Chip
            key={group.id}
            label={group.name}
            active={groupIds.includes(group.id)}
            onPress={() => setGroupIds((current) => current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id])}/>)}
        </View>}
      </GuideTarget>
      {kind === 'poll' && <View style={{ gap: spacing.xs }}>
        <AppText variant="subhead">{t('Thời hạn')}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {POLL_HOURS.map((value) => <Chip key={value} label={value === 24 ? t('1 ngày') : t('{0} giờ', value)} active={hours === value} onPress={() => setHours(value)}/>)}
        </View>
      </View>}
      {formError ? <Notice tone="error" text={formError}/> : null}
      <GuideTarget id={assets.length > 0 && !preparing ? 'post-submit' : undefined} press={submit}>
        <AppButton
          title={kind === 'poll' ? t('Đăng bình chọn') : t('Đăng outfit')}
          disabled={!assets.length || preparing}
          onPress={submit}/>
      </GuideTarget>
    </KeyboardScrollView>
    <SavedOutfitPhotosSheet
      visible={savedOpen}
      max={MAX_IMAGES - assets.length}
      onClose={() => setSavedOpen(false)}
      onPick={(picked) => setAssets((current) => [...current, ...picked.filter((asset) => !current.some((item) => item.uri === asset.uri))].slice(0, MAX_IMAGES))}/>
  </GuideScope>;
}

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const colors = useColors();
  const brand = useBrandColors();
  return <PressableScale
    accessibilityRole="button"
    accessibilityState={{ selected: active }}
    onPress={() => { haptic.select(); onPress(); }}
    scaleTo={0.94}
    style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radius.full, borderWidth: 1, borderColor: active ? brand.primary : colors.separator, backgroundColor: active ? brand.primary : colors.surface }}>
    <AppText selectable={false} variant="caption" style={{ color: active ? colors.onBrand : colors.label, fontWeight: '700' }}>{label}</AppText>
  </PressableScale>;
}
