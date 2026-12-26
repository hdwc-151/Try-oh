type Translate = (source: string, ...args: unknown[]) => string

// Khớp "Password requirements" của Supabase Auth: chỉ tính chữ cái không dấu và đúng các ký hiệu này.
const RULES: readonly { label: string; pattern: RegExp }[] = [
  { label: 'ít nhất 8 ký tự', pattern: /^[\s\S]{8,}$/ },
  { label: 'chữ thường', pattern: /[a-z]/ },
  { label: 'chữ hoa', pattern: /[A-Z]/ },
  { label: 'số', pattern: /[0-9]/ },
  { label: 'ký tự đặc biệt (như ! @ #)', pattern: /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/ },
]

/** Câu báo những gì mật khẩu còn thiếu, hoặc null nếu đã đủ. */
export function passwordProblem(password: string, t: Translate): string | null {
  const missing = RULES.filter(rule => !rule.pattern.test(password)).map(rule => t(rule.label))
  return missing.length > 0 ? t('Mật khẩu còn cần: {0}.', missing.join(', ')) : null
}

/** Dòng gợi ý dưới ô mật khẩu mới, đổi theo những gì đang gõ. */
export function passwordHint(password: string, t: Translate): string {
  if (!password) return t('Ít nhất 8 ký tự, gồm chữ thường, chữ hoa, số và ký tự đặc biệt (như ! @ #).')
  return passwordProblem(password, t) ?? t('Mật khẩu đã đủ yêu cầu.')
}
