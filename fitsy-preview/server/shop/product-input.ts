import { GARMENT_CATEGORIES } from '../garments/garment.js'
import { shopCollections, shopDetailTextLimits, type ShopDetailField, type ShopProductDetails, type ShopProductEdit, type ShopProductInput } from './types.js'

/*
 * Kiểm tra dữ liệu sản phẩm do admin/KOC nhập tay hoặc import từ file của portal affiliate.
 * Link mua chỉ nhận domain Shopee: /go/:id chuyển hướng tới đây, nên một link lạ sẽ biến
 * app thành open redirect. Ảnh chỉ nhận CDN của Shopee vì CSP img-src chỉ mở các host này.
 */

const AFFILIATE_HOSTS = new Set(['s.shopee.vn', 'shopee.vn'])
export const SHOP_IMAGE_HOSTS = ['down-vn.img.susercontent.com', 'cf.shopee.vn'] as const
const IMAGE_HOSTS = new Set<string>(SHOP_IMAGE_HOSTS)

export class ShopInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShopInputError'
  }
}

const parseHttpsUrl = (value: string): URL | null => {
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password ? url : null
  } catch {
    return null
  }
}

export const normalizeAffiliateUrl = (value: unknown): string => {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) throw new ShopInputError('Thiếu link sản phẩm.')
  // Link copy từ portal đôi khi thiếu "https://".
  const url = parseHttpsUrl(/^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, 'https:') : `https://${raw}`)
  const host = url?.hostname.toLowerCase().replace(/^www\./, '')
  if (!url || !host || !AFFILIATE_HOSTS.has(host)) throw new ShopInputError('Link phải là link Shopee (s.shopee.vn hoặc shopee.vn).')
  url.hash = ''
  const normalized = url.toString()
  if (normalized.length > 1000) throw new ShopInputError('Link quá dài.')
  return normalized
}

export const normalizeImageUrl = (value: unknown): string | null => {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return null
  const url = parseHttpsUrl(raw.startsWith('//') ? `https:${raw}` : raw)
  if (!url || !IMAGE_HOSTS.has(url.hostname.toLowerCase())) throw new ShopInputError('Ảnh phải là link ảnh trên Shopee (down-vn.img.susercontent.com).')
  const normalized = url.toString()
  if (normalized.length > 1000) throw new ShopInputError('Link ảnh quá dài.')
  return normalized
}

export const normalizeTitle = (value: unknown): string => {
  const title = typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
  if (!title) throw new ShopInputError('Thiếu tên sản phẩm.')
  return title.length > 200 ? `${title.slice(0, 199).trimEnd()}…` : title
}

/** Nhận số hoặc chuỗi kiểu "₫225.000", "225,000 đ", "225000". */
export const normalizePrice = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null
  let amount: number
  if (typeof value === 'number') amount = value
  else if (typeof value === 'string') {
    // Shopee xuất giá rút gọn: "194,0k" = 194.000 ₫, "1,0tr" = 1.000.000 ₫.
    const short = value.trim().toLowerCase().match(/^₫?\s*(\d+(?:[.,]\d+)?)\s*(k|tr)$/)
    if (short) {
      amount = Number(short[1]!.replace(',', '.')) * (short[2] === 'tr' ? 1_000_000 : 1_000)
    } else {
      const digits = value.replace(/[^\d]/g, '')
      if (!digits) return null
      amount = Number(digits)
    }
  } else throw new ShopInputError('Giá không hợp lệ.')
  if (!Number.isFinite(amount) || amount < 0 || amount > 1_000_000_000) throw new ShopInputError('Giá không hợp lệ.')
  return Math.round(amount)
}

export const normalizeSubId = (value: unknown): string | null => {
  const raw = typeof value === 'string' ? value.trim() : ''
  if (!raw) return null
  if (!/^[A-Za-z0-9]{1,50}$/.test(raw)) throw new ShopInputError('Sub_id chỉ gồm chữ và số (a-z, A-Z, 0-9), tối đa 50 ký tự.')
  return raw
}

export function parseShopProductDetails(raw: unknown): ShopProductDetails | null {
  if (raw === null) return null
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ShopInputError('Thông tin sản phẩm không hợp lệ.')
  const input = raw as Record<string, unknown>
  const details: ShopProductDetails = {}
  for (const field of Object.keys(shopDetailTextLimits) as ShopDetailField[]) {
    const value = input[field]
    if (value === undefined || value === null || value === '') continue
    if (typeof value !== 'string') throw new ShopInputError('Mô tả sản phẩm phải là văn bản.')
    const normalized = value.replace(/\s+/g, ' ').trim()
    if (normalized.length > shopDetailTextLimits[field] || /[\p{Cc}\p{Cf}]/u.test(normalized)) {
      throw new ShopInputError('Mô tả sản phẩm quá dài hoặc có ký tự không hợp lệ.')
    }
    if (normalized) details[field] = normalized
  }
  if (input.collection !== undefined && input.collection !== '') {
    const collection = shopCollections.find(value => value === input.collection)
    if (!collection) throw new ShopInputError('Nhóm khám phá không hợp lệ.')
    if (collection === 'local-workshop' && (!details.maker || !details.origin)) {
      throw new ShopInputError('Sản phẩm từ xưởng địa phương cần tên xưởng và nơi sản xuất.')
    }
    details.collection = collection
  }
  if (input.garmentCategory !== undefined && input.garmentCategory !== '') {
    const category = GARMENT_CATEGORIES.find(value => value === input.garmentCategory)
    if (!category) throw new ShopInputError('Nhóm trang phục không hợp lệ.')
    details.garmentCategory = category
  }
  return Object.keys(details).length > 0 ? details : null
}

/** Giá và ảnh trống sẽ bị xóa. Nếu phiên bản cũ không gửi details thì giữ dữ liệu hiện tại. */
export const parseShopProductEdit = (body: Record<string, unknown>): ShopProductEdit => ({
  title: normalizeTitle(body.title),
  priceVnd: normalizePrice(body.priceVnd),
  imageUrl: normalizeImageUrl(body.imageUrl),
  ...(Object.hasOwn(body, 'details') ? { details: parseShopProductDetails(body.details) } : {}),
})

export const parseShopProductInput = (body: Record<string, unknown>): ShopProductInput => ({
  affiliateUrl: normalizeAffiliateUrl(body.affiliateUrl),
  title: normalizeTitle(body.title),
  priceVnd: normalizePrice(body.priceVnd),
  imageUrl: normalizeImageUrl(body.imageUrl),
  subId: normalizeSubId(body.subId),
  ...(Object.hasOwn(body, 'details') ? { details: parseShopProductDetails(body.details) } : {}),
})
