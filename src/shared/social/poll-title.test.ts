import { afterEach, describe, expect, it } from 'vitest'
import { setAppLanguageLive } from '../../i18n'
import { pollTitle } from './poll-title'

describe('pollTitle', () => {
  afterEach(() => setAppLanguageLive('vi'))

  it('shows the default question in the viewer language and keeps custom ones', () => {
    setAppLanguageLive('en')
    expect(pollTitle('Mình nên chọn bộ nào?')).toBe('Which outfit should I pick?')
    expect(pollTitle('Đi tiệc mặc gì?')).toBe('Đi tiệc mặc gì?')
    setAppLanguageLive('vi')
    expect(pollTitle('Which outfit should I pick?')).toBe('Mình nên chọn bộ nào?')
  })
})
