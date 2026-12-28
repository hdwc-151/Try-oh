import sharp from 'sharp'

/** Giá trị cấu hình: lấy tỉ lệ khung gần nhất với ảnh người (mặc định). */
export const MATCH_PERSON_ASPECT = 'match'

/** Tỉ lệ dọc/vuông FLUX 3 Klein trên OpenRouter nhận (giá trị khác bị từ chối). */
const PORTRAIT_RATIOS = ['1:2', '9:16', '2:3', '5:7', '3:4', '4:5', '1:1'] as const

const ratioValue = (ratio: string) => {
  const [w, h] = ratio.split(':').map(Number)
  return w! / h!
}

/**
 * Tỉ lệ khung đầu ra gần nhất với ảnh người (so theo log để 2:3 và 4:5 cách đều). Khung khác ảnh gốc buộc
 * model bố cục lại cả người, làm mất dáng và lệch tỉ lệ cơ thể. Ảnh ngang dùng 1:1 vì ảnh thử đồ là ảnh dọc.
 */
export function closestPortraitAspect(width: number, height: number): string {
  const target = Math.log(Math.min(width / height, 1))
  let best: string = '1:1'
  for (const ratio of PORTRAIT_RATIOS) {
    if (Math.abs(Math.log(ratioValue(ratio)) - target) < Math.abs(Math.log(ratioValue(best)) - target)) best = ratio
  }
  return best
}

/** Tỉ lệ cho một lượt tạo: cấu hình cố định (vd. "4:5") thì giữ nguyên; "match" thì theo ảnh đầu tiên. */
export async function outputAspectRatio(configured: string | undefined, firstImageBase64: string | undefined, fallback = '4:5'): Promise<string> {
  const fixed = configured?.trim()
  if (fixed && fixed !== MATCH_PERSON_ASPECT) return fixed
  if (!firstImageBase64) return fallback
  try {
    const { width, height } = await sharp(Buffer.from(firstImageBase64, 'base64')).metadata()
    return width && height ? closestPortraitAspect(width, height) : fallback
  } catch {
    return fallback
  }
}
