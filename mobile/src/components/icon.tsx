import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ColorValue } from 'react-native';

type IconName = Exclude<SymbolViewProps['name'], string>;

/** SF Symbols trên iOS, Material Symbols trên Android/web. */
const icons = {
  bell: { ios: 'bell', android: 'notifications', web: 'notifications' },
  person: { ios: 'person.crop.circle', android: 'account_circle', web: 'account_circle' },
  hanger: { ios: 'hanger', android: 'apparel', web: 'apparel' },
  wardrobe: { ios: 'cabinet', android: 'door_sliding', web: 'door_sliding' },
  bag: { ios: 'bag', android: 'shopping_bag', web: 'shopping_bag' },
  check: { ios: 'checkmark', android: 'check', web: 'check' },
  arrow: { ios: 'arrow.right', android: 'arrow_forward', web: 'arrow_forward' },
  sparkles: { ios: 'sparkles', android: 'auto_awesome', web: 'auto_awesome' },
  plus: { ios: 'plus', android: 'add', web: 'add' },
  photo: { ios: 'person.crop.rectangle', android: 'add_photo_alternate', web: 'add_photo_alternate' },
  filter: { ios: 'slider.horizontal.3', android: 'tune', web: 'tune' },
  search: { ios: 'magnifyingglass', android: 'search', web: 'search' },
  close: { ios: 'xmark', android: 'close', web: 'close' },
  edit: { ios: 'pencil', android: 'edit', web: 'edit' },
  trash: { ios: 'trash', android: 'delete', web: 'delete' },
  checkboxOn: { ios: 'checkmark.square.fill', android: 'check_box', web: 'check_box' },
  checkboxOff: { ios: 'square', android: 'check_box_outline_blank', web: 'check_box_outline_blank' },
  shield: { ios: 'checkmark.shield', android: 'verified_user', web: 'verified_user' },
  lock: { ios: 'lock', android: 'lock', web: 'lock' },
  people: { ios: 'person.2', android: 'group', web: 'group' },
  gear: { ios: 'gearshape', android: 'settings', web: 'settings' },
  camera: { ios: 'camera', android: 'photo_camera', web: 'photo_camera' },
  gallery: { ios: 'photo.on.rectangle', android: 'photo_library', web: 'photo_library' },
  link: { ios: 'link', android: 'link', web: 'link' },
  qr: { ios: 'qrcode', android: 'qr_code_2', web: 'qr_code_2' },
  cloudOff: { ios: 'wifi.exclamationmark', android: 'cloud_off', web: 'cloud_off' },
  chevronLeft: { ios: 'chevron.left', android: 'chevron_left', web: 'chevron_left' },
  chevronRight: { ios: 'chevron.right', android: 'chevron_right', web: 'chevron_right' },
  triangleDown: { ios: 'arrowtriangle.down.fill', android: 'arrow_drop_down', web: 'arrow_drop_down' },
  moon: { ios: 'moon.fill', android: 'dark_mode', web: 'dark_mode' },
  download: { ios: 'square.and.arrow.down', android: 'download', web: 'download' },
  info: { ios: 'info.circle', android: 'info', web: 'info' },
  card: { ios: 'creditcard', android: 'credit_card', web: 'credit_card' },
  logout: { ios: 'rectangle.portrait.and.arrow.right', android: 'logout', web: 'logout' },
  minus: { ios: 'minus', android: 'remove', web: 'remove' },
  verified: { ios: 'checkmark.seal.fill', android: 'verified', web: 'verified' },
  grid: { ios: 'square.grid.3x3', android: 'grid_view', web: 'grid_view' },
  location: { ios: 'location.fill', android: 'near_me', web: 'near_me' },
  explore: { ios: 'safari', android: 'explore', web: 'explore' },
  exploreFill: { ios: 'safari.fill', android: 'explore', web: 'explore' },
  heart: { ios: 'heart', android: 'favorite', web: 'favorite' },
  heartFill: { ios: 'heart.fill', android: 'favorite', web: 'favorite' },
  personFill: { ios: 'person.fill', android: 'person', web: 'person' },
  wardrobeFill: { ios: 'cabinet.fill', android: 'door_sliding', web: 'door_sliding' },
  sun: { ios: 'sun.max.fill', android: 'sunny', web: 'sunny' },
  cloudSun: { ios: 'cloud.sun.fill', android: 'partly_cloudy_day', web: 'partly_cloudy_day' },
  cloud: { ios: 'cloud.fill', android: 'cloud', web: 'cloud' },
  fog: { ios: 'cloud.fog.fill', android: 'foggy', web: 'foggy' },
  drizzle: { ios: 'cloud.drizzle.fill', android: 'rainy_light', web: 'rainy_light' },
  rain: { ios: 'cloud.rain.fill', android: 'rainy', web: 'rainy' },
  storm: { ios: 'cloud.bolt.rain.fill', android: 'thunderstorm', web: 'thunderstorm' },
} satisfies Record<string, IconName>;

export type AppIconName = keyof typeof icons;

export function AppIcon({ name, size = 22, color }: { name: AppIconName; size?: number; color: ColorValue }) {
  return <SymbolView name={icons[name] as IconName} size={size} tintColor={color} />;
}
