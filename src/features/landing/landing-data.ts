/** Dữ liệu không phụ thuộc ngôn ngữ của landing. Tên bộ và tên món nằm ở landing-copy.ts, cùng thứ tự với các danh sách dưới đây. */

/** Chỗ gắn dây chú thích trên ảnh người mẫu (0 đến 1, từ góc trên trái) và phía đặt chữ. */
export type Pin = { x: number; y: number; side: 'left' | 'right' }
const left = (x: number, y: number): Pin => ({ x, y, side: 'left' })
const right = (x: number, y: number): Pin => ({ x, y, side: 'right' })

export const HERO_LOOKS: { id: string; height: number; pins: Pin[] }[] = [
  { id: 'hero-32', height: 1.6, pins: [right(0.928, 0.339), left(0.359, 0.572), right(0.743, 0.963)] },
  { id: 'hero-34', height: 1.7, pins: [right(0.653, 0.048), right(0.918, 0.336), left(0.467, 0.41), left(0.262, 0.709), right(0.781, 0.971)] },
  { id: 'hero-36', height: 1.6, pins: [right(0.924, 0.339), left(0.161, 0.674), right(0.853, 0.975)] },
  { id: 'hero-35', height: 1.7, pins: [right(0.76, 0.269), left(0.091, 0.372), right(0.774, 0.689), left(0.188, 0.968)] },
  { id: 'hero-37', height: 1.6, pins: [right(0.732, 0.318), left(0.15, 0.396), left(0.423, 0.552), right(0.957, 0.678), left(0.34, 0.864)] },
  { id: 'hero-33', height: 1.7, pins: [right(0.699, 0.062), left(0.383, 0.088), right(0.947, 0.334), left(0.187, 0.604), right(0.713, 0.967)] },
]

export const RAIL_PIECES: { id: string; height: number; clipped?: boolean }[] = [
  { id: 'basic-tops-25', height: 0.98 },
  { id: 'boho-outerwear-05', height: 0.84 },
  { id: 'minimal-outerwear-03', height: 1.42 },
  { id: 'coquette-outerwear-08', height: 0.88 },
  { id: 'boho-bottoms-01', height: 1.24, clipped: true },
  { id: 'business-outerwear-09', height: 1.02 },
  { id: 'basic-tops-18', height: 0.94 },
  { id: 'basic-onepiece-05', height: 1.4 },
  { id: 'coquette-outerwear-09', height: 0.84 },
  { id: 'basic-tops-08', height: 0.96 },
  { id: 'dark-academia-outerwear-05', height: 1.38 },
  { id: 'boho-outerwear-09', height: 0.92 },
  { id: 'basic-tops-21', height: 1 },
  { id: 'dark-academia-bottoms-09', height: 1.06, clipped: true },
]
export const RAIL_START = 5

export type Band = 'tops' | 'bottoms' | 'shoes'
export const BANDS: Band[] = ['tops', 'bottoms', 'shoes']

type BandImage = { id: string; height: number; align: 'top' | 'bottom' | 'center' }
const images = (prefix: string, align: BandImage['align'], heights: number[]): BandImage[] =>
  heights.map((height, i) => ({ id: `${prefix}${i}`, height, align }))

/** Ảnh từng nhóm: chiều cao tính theo % khung (áo khoác dài tràn xuống dưới) và cạnh được canh. */
export const BAND_IMAGES: Record<Band, BandImage[]> = {
  tops: images('mix-t', 'top', [138, 100, 104, 66, 94, 152, 152, 98, 110, 104, 88])
    .map((image, i) => ([3, 4, 10].includes(i) ? { ...image, align: 'bottom' } : image)),
  bottoms: images('mix-b', 'top', [100, 78, 100, 58, 100, 100, 100, 60, 60]),
  shoes: images('mix-s', 'center', Array(9).fill(100)),
}

/** Món hợp với từng mức: lạnh, se lạnh, mát, nóng. Món đầu là món hiện ra khi vừa đổi mức. */
export const FITTING: Record<Band, number[][]> = {
  tops: [[0, 5, 6], [1, 7, 8], [2, 9, 4], [3, 10, 4]],
  bottoms: [[0, 6, 5], [1, 5, 0], [2, 4, 0], [3, 8, 7]],
  shoes: [[0, 5, 6], [1, 5, 2], [2, 7, 4], [3, 8, 7]],
}
export const TEMPERATURE = { min: 10, max: 38, start: 25 }
export const temperatureZone = (degrees: number) => (degrees <= 16 ? 0 : degrees <= 22 ? 1 : degrees <= 28 ? 2 : 3)

/** Bộ ở phần "ghép lên ảnh": ảnh và mã bộ tương ứng trong runway-looks.ts. */
export const TRY_ON_LOOKS = [
  { image: 'look-10', pendingLook: 9 },
  { image: 'look-04', pendingLook: 3 },
  { image: 'look-08', pendingLook: 7 },
]
