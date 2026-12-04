import { Image } from 'expo-image';
import { View } from 'react-native';
import { starterPhotos } from '../../../src/shared/wardrobe/starter-photos';

export function StarterThumbnail({ item, size = 48 }: { item: { id: string; dominantHex: string }; size?: number }) {
  const source = starterPhotos[item.id];
  const style = { width: size, height: size, borderRadius: 8 };
  return source
    ? <Image accessible={false} source={source} contentFit="contain" style={style}/>
    : <View accessible={false} style={[style, { backgroundColor: item.dominantHex }]}/>;
}
