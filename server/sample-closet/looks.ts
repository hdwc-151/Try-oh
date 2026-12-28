import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { SAMPLE_LOOK_IDS } from './look-ids.generated.js'

/**
 * "Bộ phối sẵn" của Tủ đồ mẫu: ảnh cả bộ (áo, quần/váy, giày, phụ kiện chụp chung) đóng gói trong
 * public/sample-closet/looks, khi build được Vite chép sang dist/.
 */
const LOOK_IDS = new Set(SAMPLE_LOOK_IDS)

export const isSampleLookId = (value: unknown): value is string => typeof value === 'string' && LOOK_IDS.has(value)

const roots = [path.resolve('dist'), path.resolve('public')]

/** Ảnh webp của bộ phối sẵn; không tìm thấy thì null. */
export async function readSampleLook(id: string): Promise<Buffer | null> {
  if (!isSampleLookId(id)) return null
  for (const root of roots) {
    try {
      return await readFile(path.join(root, 'sample-closet', 'looks', `${id}.webp`))
    } catch {
      // Thử thư mục tiếp theo (dev chạy từ public/, bản build từ dist/).
    }
  }
  return null
}
