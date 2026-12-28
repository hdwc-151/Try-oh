export const DEFAULT_IMAGE_CREDITS = 5
export const MAX_MANUAL_CREDITS = 1_000_000

export type CreditStatus = {
  remaining: number | null
  limit: number
  unlimited: boolean
}

export type CreditReservation = {
  amount: number
  charged: boolean
  /** Khoá của lượt trừ credit (T6): sổ cái ghi cùng khoá cho lượt trừ và các lượt hoàn, để không hoàn quá số đã trừ. */
  key?: string
}
