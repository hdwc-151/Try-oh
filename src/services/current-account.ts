/** Tài khoản tab này đang hiển thị. Tab khác có thể đã đổi tài khoản, khi đó cookie không còn khớp. */
let currentAccountId: string | null = null

export const setCurrentAccount = (id: string | null) => { currentAccountId = id }

/** Máy chủ từ chối (409) khi cookie thuộc tài khoản khác với tài khoản gửi kèm. */
export const accountHeaders = (userId: string | null = currentAccountId): Record<string, string> =>
  userId ? { 'X-Fitsy-Account': userId } : {}
