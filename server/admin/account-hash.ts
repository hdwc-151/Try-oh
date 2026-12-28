import { createHmac } from 'node:crypto'

const GMAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com'])

/** Các cách viết cùng về một hộp thư: chữ hoa, "+nhãn", dấu chấm của Gmail. */
export const normalizeAccountEmail = (email: string): string | null => {
  const value = email.trim().toLowerCase()
  const at = value.lastIndexOf('@')
  if (at < 1 || at === value.length - 1) return null
  let local = value.slice(0, at).split('+')[0] ?? ''
  let domain = value.slice(at + 1)
  if (GMAIL_DOMAINS.has(domain)) {
    local = local.replaceAll('.', '')
    domain = 'gmail.com'
  }
  return local ? `${local}@${domain}` : null
}

/** Mã băm có khoá: không có khoá máy chủ thì không dò ngược ra email từ bảng deleted_account_credits. */
export const hashAccountEmail = (email: string, secret: string): string | null => {
  const normalized = normalizeAccountEmail(email)
  return normalized ? createHmac('sha256', secret).update(normalized).digest('hex') : null
}
