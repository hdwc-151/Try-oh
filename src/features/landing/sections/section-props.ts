import type { LandingCopy } from '../landing-copy'
import type { LandingMode } from '../motion'

export type SectionProps = {
  copy: LandingCopy
  mode: LandingMode
  night: boolean
  /** Cảnh 3D không dựng được: cả trang chuyển sang bản dùng ảnh. */
  onFail: (error: unknown) => void
}
