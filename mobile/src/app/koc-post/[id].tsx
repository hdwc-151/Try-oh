import { Redirect, useLocalSearchParams } from 'expo-router';

import { KocPostDetail } from '@/components/koc-post-detail';
import { useFeature } from '@/hooks/use-feature-flags';

/** Chi tiết bài KOC (mở từ bảng tin "Cảm hứng", trang cá nhân, bình chọn). Luồng KOC tắt thì về trang chủ. */
export default function KocPostRoute() {
  const { id: rawId } = useLocalSearchParams<{ id: string }>();
  const id = typeof rawId === 'string' ? rawId : '';
  const kocEnabled = useFeature('koc');
  if (!kocEnabled) return <Redirect href="/"/>;
  return <KocPostDetail id={id}/>;
}
