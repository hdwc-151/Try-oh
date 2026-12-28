const DIGITS: Record<string, readonly string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
}

// Ký hiệu % gọn ở góc trên-phải (3x7) giống mẫu
const PERCENT_SIGN: readonly string[] = [
  '101',
  '001',
  '010',
  '100',
  '101',
  '000',
  '000',
]

// Dấu tick 15x7 giống khung hoàn tất trong ảnh mẫu
const CHECKMARK_GRID: readonly string[] = [
  '000000000000100',
  '000000000001000',
  '000000000010000',
  '001000000100000',
  '001100001100000',
  '000110011000000',
  '000011110000000',
]

export const MATRIX_ROWS = 7
export const MATRIX_COLS = 15

/**
 * Tạo lưới 7x15 điểm sáng cho phần trăm tiến độ (1..99%) hoặc dấu tick hoàn tất.
 */
export function buildDotMatrixGrid(percent: number, completed = false): boolean[][] {
  if (completed) {
    return CHECKMARK_GRID.map((row) => row.split('').map((c) => c === '1'))
  }

  const clamped = Math.max(0, Math.min(99, Math.round(percent)))
  const text = String(clamped).padStart(2, '0')
  const d1 = DIGITS[text[0]] ?? DIGITS['0']
  const d2 = DIGITS[text[1]] ?? DIGITS['0']

  const grid: boolean[][] = []
  for (let r = 0; r < MATRIX_ROWS; r++) {
    const rowStr = `${d1[r]}0${d2[r]}0${PERCENT_SIGN[r]}`
    grid.push(rowStr.split('').map((c) => c === '1'))
  }
  return grid
}
