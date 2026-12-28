import { AuthError } from '../auth/auth-service.js'
import { MAX_CLOSET_QUERY_LENGTH } from '../closet-search/match.js'

export type ListOptions = { limit?: number; offset?: number }

export const parsePagination = (query: Record<string, unknown>, maxLimit = 100): Required<ListOptions> | undefined => {
  if (query.limit === undefined && query.offset === undefined) return undefined
  const limit = Number(query.limit ?? 50)
  const offset = Number(query.offset ?? 0)
  if (!Number.isInteger(limit) || limit < 1 || limit > maxLimit || !Number.isInteger(offset) || offset < 0) {
    throw new AuthError(400, `Phân trang không hợp lệ. limit phải từ 1 đến ${maxLimit} và offset không được âm.`)
  }
  return { limit, offset }
}

export const pageMetadata = (offset: number, itemCount: number, total: number) => ({
  total,
  nextOffset: offset + itemCount < total ? offset + itemCount : null,
})

export function parseClosetQuery(value: unknown) {
  if (value === undefined) return ''
  if (typeof value !== 'string' || value.length > MAX_CLOSET_QUERY_LENGTH) {
    throw new AuthError(400, 'Từ khóa tìm kiếm tối đa 96 ký tự.')
  }
  return value.trim()
}
