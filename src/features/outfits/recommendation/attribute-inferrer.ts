import type { GarmentColorGroup } from './types'

/**
 * Trích xuất nhóm màu chủ đạo dựa trên tên sản phẩm tiếng Việt hoặc tiếng Anh.
 */
export function inferColorFromName(name: string): GarmentColorGroup {
  if (!name || typeof name !== 'string') return 'other'
  const n = name.toLowerCase().trim()

  if (n.includes('trắng') || n.includes('white') || n.includes('kem') || n.includes('ivory')) return 'white'
  if (n.includes('đen') || n.includes('black') || n.includes('tối')) return 'black'
  if (n.includes('xám') || n.includes('ghi') || n.includes('gray') || n.includes('grey')) return 'gray'
  if (n.includes('be') || n.includes('beige') || n.includes('khaki') || n.includes('kaki') || n.includes('nude')) return 'beige'
  if (n.includes('nâu') || n.includes('brown') || n.includes('caramel') || n.includes('da bò')) return 'brown'
  // Ưu tiên kiểm tra xanh lá / rêu trước xanh thông thường
  if (n.includes('xanh lá') || n.includes('green') || n.includes('rêu') || n.includes('olive') || n.includes('lục')) return 'green'
  if (
    n.includes('xanh dương') ||
    n.includes('navy') ||
    n.includes('blue') ||
    n.includes('chàm') ||
    n.includes('denim') ||
    n.includes('da trời') ||
    n.includes('lam') ||
    n.includes('xanh')
  ) {
    return 'blue'
  }
  if (n.includes('đỏ') || n.includes('red') || n.includes('mận') || n.includes('burgundy')) return 'red'
  if (n.includes('vàng') || n.includes('yellow') || n.includes('mustard')) return 'yellow'
  if (n.includes('hồng') || n.includes('pink') || n.includes('rose')) return 'pink'

  return 'other'
}
