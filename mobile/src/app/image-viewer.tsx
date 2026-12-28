import { Stack, router, useLocalSearchParams } from 'expo-router';

import { ZoomableImage } from '@/components/image-zoom-viewer';
import { t } from '@/i18n';

export default function ImageViewerRoute() {
  const params = useLocalSearchParams<{ uri?: string; title?: string }>();
  const uri = typeof params.uri === 'string' ? params.uri : '';
  const title = typeof params.title === 'string' ? params.title : t('Xem ảnh');
  return <>
    <Stack.Screen options={{ title }}/>
    <ZoomableImage uri={uri} title={title} onClose={() => { if (router.canGoBack()) router.back(); }}/>
  </>;
}
