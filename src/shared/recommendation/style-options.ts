/** Phong cách và họ màu cho hồ sơ gu phối đồ (khớp GARMENT_STYLES và COLOR_FAMILIES ở máy chủ). */
export const STYLE_OPTIONS: { id: string; label: string }[] = [
  { id: 'casual', label: 'Thường ngày' },
  { id: 'street', label: 'Đường phố' },
  { id: 'sport', label: 'Thể thao' },
  { id: 'office', label: 'Công sở' },
  { id: 'formal', label: 'Trang trọng' },
  { id: 'party', label: 'Dự tiệc' },
  { id: 'traditional', label: 'Truyền thống' },
  { id: 'cosplay', label: 'Hóa trang' },
  { id: 'loungewear', label: 'Mặc nhà' },
]

export const COLOR_OPTIONS: { id: string; label: string; hex: string }[] = [
  { id: 'black', label: 'Đen', hex: '#171717' },
  { id: 'white', label: 'Trắng', hex: '#ffffff' },
  { id: 'gray', label: 'Xám', hex: '#9ca3af' },
  { id: 'beige', label: 'Be', hex: '#d4c5b0' },
  { id: 'navy', label: 'Xanh navy', hex: '#1e2a4a' },
  { id: 'brown', label: 'Nâu', hex: '#7a4a2a' },
  { id: 'red', label: 'Đỏ', hex: '#c0392b' },
  { id: 'orange', label: 'Cam', hex: '#e67e22' },
  { id: 'yellow', label: 'Vàng', hex: '#f1c40f' },
  { id: 'green', label: 'Xanh lá', hex: '#3a7d44' },
  { id: 'blue', label: 'Xanh dương', hex: '#2e6fd8' },
  { id: 'purple', label: 'Tím', hex: '#7d3cc8' },
  { id: 'pink', label: 'Hồng', hex: '#e8799d' },
]

export type StyleProfileField = 'favoriteStyles' | 'favoriteColors' | 'bannedStyles' | 'bannedColors'

/** Bật/tắt một lựa chọn; một phong cách/màu không thể vừa yêu thích vừa bị cấm (chọn bên này thì bỏ bên kia). */
export function toggleProfileValue<T extends Record<StyleProfileField, string[]>>(profile: T, field: StyleProfileField, value: string): T {
  const opposite: Record<StyleProfileField, StyleProfileField> = {
    favoriteStyles: 'bannedStyles', bannedStyles: 'favoriteStyles', favoriteColors: 'bannedColors', bannedColors: 'favoriteColors',
  }
  const selected = profile[field].includes(value)
  return {
    ...profile,
    [field]: selected ? profile[field].filter((item) => item !== value) : [...profile[field], value],
    [opposite[field]]: selected ? profile[opposite[field]] : profile[opposite[field]].filter((item) => item !== value),
  }
}
