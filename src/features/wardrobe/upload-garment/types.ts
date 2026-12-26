import type { GarmentAttributes, GarmentCategory } from '../../../types/fitting-room'

export type ExtractedGarmentCard = {
  id: string
  category: GarmentCategory
  name: string
  description: string
  blob: Blob
  previewUrl: string
  selected: boolean
  attributes?: GarmentAttributes
  /** Tên AI đặt bằng cả tiếng Việt và tiếng Anh. */
  names?: { vi: string; en: string }
}

export type GarmentZoomImage = {
  url: string
  title: string
}

/** 'all' = AI tách mọi món có trong một ảnh (OutfitExtractForm). */
export type AddGarmentCategory = GarmentCategory | 'all'
