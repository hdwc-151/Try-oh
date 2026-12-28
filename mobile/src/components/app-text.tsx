import { Text, type TextProps } from 'react-native';

import { type, useColors } from '@/theme';

export function AppText({ variant = 'body', style, selectable, numberOfLines, ...props }: TextProps & { variant?: keyof typeof type }) {
  const colors = useColors();
  const color = variant === 'subhead' || variant === 'caption' ? colors.secondaryLabel : colors.label;
  // Android không cắt "…" cho chữ selectable có numberOfLines (chữ bị cắt nửa dòng), nên tắt selectable khi giới hạn dòng.
  return <Text selectable={selectable ?? numberOfLines === undefined} numberOfLines={numberOfLines} style={[type[variant], { color }, style]} {...props} />;
}
