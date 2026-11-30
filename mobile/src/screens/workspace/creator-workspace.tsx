import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { StyleSheet, Switch, TextInput, View } from 'react-native';

import { AppButton } from '@/components/app-button';
import { AppText } from '@/components/app-text';
import { apiRequest } from '@/services/api-client';
import { imageUploadFile } from '@/services/image-upload';
import { colors, radius, spacing } from '@/theme';
import type { SocialSnapshot } from '@/types/api';

const socialKey = ['social'];

export function CreatorWorkspace({ userId, onOpenWeb }: { userId: string; onOpenWeb: () => void }) {
  const router = useRouter();
  const cache = useQueryClient();
  const [compose, setCompose] = useState(false);
  const [photos, setPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [caption, setCaption] = useState('');
  const [isPublic, setPublic] = useState(true);
  const [notice, setNotice] = useState('');
  const social = useQuery({
    queryKey: socialKey,
    queryFn: ({ signal }) => apiRequest<SocialSnapshot>('/api/social', { signal }),
    staleTime: 0,
  });

  function closeComposer() {
    setCompose(false);
    setPhotos([]);
    setCaption('');
    setPublic(true);
  }

  const select = useMutation({
    mutationFn: async () => {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) throw new Error('Hãy cho phép Try-oh truy cập thư viện ảnh.');
      return ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: 3, quality: 0.9 });
    },
    onSuccess: picked => {
      if (!picked.canceled) setPhotos(picked.assets.slice(0, 3));
    },
    onError: error => setNotice(error.message),
  });

  const publish = useMutation({
    mutationFn: () => {
      const form = new FormData();
      photos.forEach((photo, index) => form.append('images', imageUploadFile(photo, `outfit-${index + 1}.jpg`)));
      form.set('kind', 'post');
      form.set('caption', caption.trim());
      form.set('visibility', isPublic ? 'public' : 'friends');
      return apiRequest<SocialSnapshot>('/api/social/publish', { method: 'POST', body: form });
    },
    onSuccess: async snapshot => {
      await cache.cancelQueries({ queryKey: socialKey });
      cache.setQueryData(socialKey, snapshot);
      closeComposer();
      setNotice('Đã đăng outfit.');
    },
    onError: error => setNotice(error.message),
  });

  const posts = social.data?.creatorFeed?.filter(post => post.owner.id === userId) ?? [];
  const editingDisabled = select.isPending || publish.isPending;

  return <>
    <AppText accessibilityRole="header" variant="title">Studio KOC/KOL</AppText>
    {social.isPending && <AppText accessibilityLiveRegion="polite" variant="subhead">Đang tải bảng tin…</AppText>}
    {social.isError && <AppButton title="Tải lại bảng tin" variant="secondary" onPress={() => void social.refetch()} />}
    {social.data && <View style={styles.metrics}>
      <View style={[styles.card, styles.metric]}>
        <AppText variant="title">{social.data.followerCount ?? 0}</AppText>
        <AppText variant="caption">Người theo dõi</AppText>
      </View>
      <View style={[styles.card, styles.metric]}>
        <AppText variant="title">{posts.length}</AppText>
        <AppText variant="caption">Bài của bạn trong bảng tin</AppText>
      </View>
    </View>}
    {compose ? <View style={styles.card}>
      <AppText accessibilityRole="header" variant="headline">Đăng outfit</AppText>
      <AppButton title={photos.length ? 'Chọn lại ảnh' : 'Chọn 1–3 ảnh'} variant="secondary" loading={select.isPending} disabled={publish.isPending} onPress={() => {
        setNotice('');
        select.mutate();
      }} />
      {photos.length > 0 && <View style={styles.metrics}>
        {photos.map((photo, index) => <Image key={photo.uri} source={photo.uri} accessibilityLabel={`Ảnh outfit ${index + 1}`} contentFit="cover" style={styles.preview} />)}
      </View>}
      <TextInput accessibilityLabel="Chú thích outfit" placeholder="Chú thích outfit (tùy chọn)" placeholderTextColor={colors.secondaryLabel}
        multiline maxLength={500} value={caption} editable={!editingDisabled} onChangeText={setCaption} style={styles.input} />
      <View style={styles.visibility}>
        <AppText variant="subhead" style={styles.metric}>{isPublic ? 'Ai cũng có thể xem' : 'Chỉ bạn bè có thể xem'}</AppText>
        <Switch accessibilityLabel="Công khai bài đăng" value={isPublic} disabled={editingDisabled} onValueChange={setPublic} />
      </View>
      <AppButton title={isPublic ? 'Đăng công khai' : 'Đăng cho bạn bè'} disabled={!photos.length || select.isPending} loading={publish.isPending} onPress={() => {
        setNotice('');
        publish.mutate();
      }} />
      <AppButton title="Hủy đăng" variant="secondary" disabled={editingDisabled} onPress={() => { closeComposer(); setNotice(''); }} />
    </View> : <AppButton title="Đăng outfit" onPress={() => { setNotice(''); setCompose(true); }} />}
    {!!notice && <AppText accessibilityLiveRegion="polite" variant="subhead">{notice}</AppText>}
    <AppButton title="Tạo bình chọn" variant="secondary" onPress={() => router.push('/poll-create')} />
    <AppButton title="Xem người theo dõi" variant="secondary" onPress={() => router.push({ pathname: '/follows', params: { tab: 'followers' } })} />
    <AppButton title="Mở Studio trên web" variant="secondary" onPress={onOpenWeb} />
  </>;
}

const styles = StyleSheet.create({
  card: { padding: spacing.md, gap: spacing.sm, backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.separator, borderWidth: 1 },
  metrics: { flexDirection: 'row', gap: spacing.sm },
  metric: { flex: 1 },
  preview: { flex: 1, aspectRatio: 1, borderRadius: radius.md, backgroundColor: colors.background },
  input: { minHeight: 80, borderWidth: 1, borderColor: colors.separator, borderRadius: radius.md, padding: spacing.sm, color: colors.label, textAlignVertical: 'top' },
  visibility: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
