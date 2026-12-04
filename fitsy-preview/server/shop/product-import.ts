import ExcelJS from 'exceljs'
import { Readable } from 'node:stream'
import { ShopInputError, normalizeAffiliateUrl, normalizeImageUrl, normalizePrice, normalizeSubId, normalizeTitle } from './product-input.js'
import type { ShopProductInput } from './types.js'

/*
 * Đọc file Excel (.xlsx) hoặc CSV xuất từ portal Shopee Affiliate ("Lấy link hàng loạt",
 * Custom Link) hay file tự soạn. Cột được nhận theo tên tiêu đề, không theo vị trí, vì định
 * dạng file của portal có thể đổi. Tối thiểu cần cột link và cột tên sản phẩm.
 */

export const MAX_IMPORT_ROWS = 500

export type ImportRowError = { row: number; message: string }
export type ParsedImport = { items: Array<ShopProductInput & { row: number }>; errors: ImportRowError[] }

type Field = 'link' | 'title' | 'price' | 'image' | 'subId'

const fold = (value: string) => value.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim()

/** Đoán trường từ tiêu đề cột; null nếu không liên quan. */
const fieldForHeader = (header: string): Field | null => {
  const text = fold(header)
  if (!text) return null
  if (/sub.?id/.test(text)) return 'subId'
  if (/anh|hinh|image|img|thumbnail|photo/.test(text)) return 'image'
  if (/link|lien ket|url/.test(text)) return 'link'
  // `gia` phải là từ riêng: "thoi gian uu dai" (thời gian) không phải cột giá.
  if (/\bgia\b|price/.test(text) && !/hoa hong|commission|giam|discount/.test(text)) return 'price'
  if (/ten|name|title|san pham|product/.test(text) && !/shop|cua hang|danh muc|category|id\b|\bma\b/.test(text)) return 'title'
  return null
}

const cellText = (value: ExcelJS.CellValue): string => {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object') {
    if ('hyperlink' in value && typeof value.hyperlink === 'string') return value.hyperlink.trim()
    if ('text' in value && typeof value.text === 'string') return value.text.trim()
    if ('richText' in value && Array.isArray(value.richText)) return value.richText.map(part => part.text).join('').trim()
    if ('result' in value && value.result !== undefined && value.result !== null) return cellText(value.result as ExcelJS.CellValue)
  }
  return ''
}

const loadWorksheet = async (buffer: Buffer): Promise<ExcelJS.Worksheet> => {
  const workbook = new ExcelJS.Workbook()
  const isZip = buffer.length > 3 && buffer[0] === 0x50 && buffer[1] === 0x4b
  try {
    if (isZip) await workbook.xlsx.load(buffer as unknown as ArrayBuffer)
    else {
      // Bỏ BOM UTF-8 của file CSV xuất từ Excel.
      const text = buffer.toString('utf8').replace(/^﻿/, '')
      await workbook.csv.read(Readable.from([text]))
    }
  } catch {
    throw new ShopInputError('Không đọc được file. Hãy dùng file .xlsx hoặc .csv.')
  }
  const sheet = workbook.worksheets[0]
  if (!sheet) throw new ShopInputError('File không có dữ liệu.')
  return sheet
}

export const parseProductImport = async (buffer: Buffer): Promise<ParsedImport> => {
  const sheet = await loadWorksheet(buffer)
  const rows: Array<{ number: number; cells: string[] }> = []
  sheet.eachRow({ includeEmpty: false }, (row, number) => {
    const values = Array.isArray(row.values) ? row.values.slice(1) : []
    rows.push({ number, cells: values.map(value => cellText(value as ExcelJS.CellValue)) })
  })

  // Dòng tiêu đề: dòng đầu tiên nhận ra được cả cột link lẫn cột tên (trong 10 dòng đầu).
  const headerIndex = rows.slice(0, 10).findIndex(row => {
    const fields = row.cells.map(fieldForHeader)
    return fields.includes('link') && fields.includes('title')
  })
  if (headerIndex < 0) throw new ShopInputError('Không tìm thấy dòng tiêu đề có cột "Link" và cột "Tên sản phẩm".')
  const headerFields = rows[headerIndex]!.cells.map(fieldForHeader)
  const dataRows = rows.slice(headerIndex + 1)
  if (dataRows.length > MAX_IMPORT_ROWS) throw new ShopInputError(`Mỗi lần import tối đa ${MAX_IMPORT_ROWS} sản phẩm.`)

  const columnsFor = (field: Field) => headerFields.flatMap((value, index) => (value === field ? [index] : []))
  // Nhiều cột link (link gốc + link rút gọn): ưu tiên cột chứa link affiliate s.shopee.vn.
  const linkColumns = columnsFor('link')
  const linkColumn = linkColumns.find(index => dataRows.some(row => /s\.shopee\.vn/i.test(row.cells[index] ?? ''))) ?? linkColumns[0]!
  const first = (field: Field) => columnsFor(field)[0]
  const titleColumn = first('title')!
  const priceColumn = first('price')
  const imageColumn = first('image')
  const subIdColumn = first('subId')

  const items: ParsedImport['items'] = []
  const errors: ImportRowError[] = []
  for (const row of dataRows) {
    const at = (index: number | undefined) => (index === undefined ? '' : row.cells[index] ?? '')
    if (row.cells.every(cell => !cell)) continue
    try {
      items.push({
        row: row.number,
        affiliateUrl: normalizeAffiliateUrl(at(linkColumn)),
        title: normalizeTitle(at(titleColumn)),
        priceVnd: normalizePrice(at(priceColumn)),
        // Ảnh sai định dạng không đáng bỏ cả dòng: để trống ảnh.
        imageUrl: (() => { try { return normalizeImageUrl(at(imageColumn)) } catch { return null } })(),
        subId: normalizeSubId(at(subIdColumn)),
      })
    } catch (error) {
      errors.push({ row: row.number, message: error instanceof ShopInputError ? error.message : 'Dòng không hợp lệ.' })
    }
  }
  return { items, errors }
}
