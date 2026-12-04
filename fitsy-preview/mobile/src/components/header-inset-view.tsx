import { useHeaderHeight } from 'expo-router/react-navigation';
import { Platform, View, type ViewProps } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Khung cho màn có header native nhưng không cuộn (camera, so sánh ảnh...).
 * Trên iOS thanh điều hướng trong suốt và nội dung được vẽ từ mép trên màn hình,
 * nên phải chừa đúng chiều cao header; Android đã tự đặt nội dung dưới header.
 * Màn dùng ScrollView thì dùng contentInsetAdjustmentBehavior="automatic" thay cho component này.
 */
export function HeaderInsetView({ style, children, ...props }: ViewProps) {
  const headerHeight = useHeaderHeight();
  const insets = useSafeAreaInsets();
  const ios = Platform.OS === 'ios';
  return <View style={{ flex: 1, paddingTop: ios ? headerHeight : 0, paddingBottom: ios ? insets.bottom : 0, backgroundColor: (style as { backgroundColor?: string } | undefined)?.backgroundColor }}>
    <View {...props} style={style}>{children}</View>
  </View>;
}
