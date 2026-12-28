/** Giống `src/shared/password-rules.ts` (máy chủ không import được từ src/); password-rules.test.ts giữ hai bên khớp nhau. */
const REQUIRED_CHARACTERS = [/[a-z]/, /[A-Z]/, /[0-9]/, /[!@#$%^&*()_+\-=[\]{};'\\:"|<>?,./`~]/]

export const PASSWORD_CHARACTERS_MESSAGE = 'Mật khẩu cần có đủ chữ thường, chữ hoa, số và ký tự đặc biệt.'

/** Câu báo mật khẩu mới chưa đạt, hoặc null nếu đã đủ. */
export const newPasswordProblem = (password: string): string | null => {
  if (password.length < 8 || password.length > 128) return 'Mật khẩu phải từ 8 đến 128 ký tự.'
  return REQUIRED_CHARACTERS.every(pattern => pattern.test(password)) ? null : PASSWORD_CHARACTERS_MESSAGE
}
