import { describe, expect, it } from 'vitest'
import { translate } from './i18n/translate'
import { passwordHint, passwordProblem } from './password-rules'

const vi = (source: string, ...args: unknown[]) => translate('vi', source, args)
const en = (source: string, ...args: unknown[]) => translate('en', source, args)

describe('password rules', () => {
  it('lists every missing part in the app language', () => {
    expect(passwordProblem('abc', vi)).toBe('Mật khẩu còn cần: ít nhất 8 ký tự, chữ hoa, số, ký tự đặc biệt (như ! @ #).')
    expect(passwordProblem('password1', en)).toBe('Your password still needs: an uppercase letter, a symbol (like ! @ #).')
  })

  it('does not count accented letters or spaces, like Supabase', () => {
    expect(passwordProblem('Đ mật khẩu 1', vi)).toBe('Mật khẩu còn cần: chữ hoa, ký tự đặc biệt (như ! @ #).')
  })

  it.each(['Password-1', 'Abcdef1]', 'Abcdef1\\', 'Abcdef1`'])('accepts %s', (password) => {
    expect(passwordProblem(password, vi)).toBeNull()
    expect(passwordHint(password, vi)).toBe('Mật khẩu đã đủ yêu cầu.')
  })
})
