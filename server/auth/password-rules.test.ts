// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { passwordProblem } from '../../src/shared/password-rules'
import { newPasswordProblem } from './password-rules.js'

describe('newPasswordProblem', () => {
  it('accepts and refuses the same passwords as the forms do', () => {
    const symbols = [..."!@#$%^&*()_+-=[]{};'\\:\"|<>?,./`~"]
    const samples = [
      'Password-1', 'password-1', 'PASSWORD-1', 'Password-', 'Password1', 'Pw-1', 'Mậtkhẩu 1', 'Mật Khẩu 1€',
      ...symbols.map(symbol => 'Password1' + symbol),
    ]
    for (const sample of samples) {
      expect(newPasswordProblem(sample) === null, sample).toBe(passwordProblem(sample, source => source) === null)
    }
  })
})
