import type { GarmentCategory } from '../../types/fitting-room'

export type SampleClosetPack = { id: string; label: { vi: string; en: string } }

/** Nhóm của Bộ phối sẵn (Nam lịch lãm, Hàn Quốc, Thu Đông...); group là mục lớn trong bảng lọc. */
export type SampleLookGroup = 'men' | 'women' | 'style'
export type SampleLookCollection = { id: string; group: SampleLookGroup; label: { vi: string; en: string } }

export type SampleClosetItem = {
  id: string
  pack: string
  category: GarmentCategory
  /** Thuộc bộ cơ bản hiện sẵn cho người mới. */
  featured?: boolean
  /** Màu trung bình của món (ước lượng, đồ hoạ tiết không chính xác). */
  hex: string
}
