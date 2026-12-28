import { initialDarkMode } from '../../lib/theme'

const FOLD = 'min(16.7vw, 11.9vh)'
const shades = [['#d5405a', 0], ['#e6465f', 0.14], ['#ff566c', 0.42], ['#ee4a64', 0.7], ['#d5405a', 1]]
const background = `repeating-linear-gradient(90deg, ${shades.map(([color, at]) => `${color} calc(${FOLD} * ${at})`).join(', ')})`

/**
 * Tấm rèm vẽ bằng CSS, cùng nếp gấp với rèm 3D, che mọi bước chờ của landing (kiểm tra đăng nhập, tải mã, dựng cảnh).
 * Không có chữ: chữ chỉ in trên rèm 3D, nên không bị nhảy khi đổi sang cảnh thật.
 */
export function CurtainPlaceholder({ night = initialDarkMode(), className = '' }: { night?: boolean; className?: string }) {
  return <div aria-hidden="true" className={'absolute inset-0 ' + className} style={{ background, filter: night ? 'brightness(0.86)' : undefined }} />
}
