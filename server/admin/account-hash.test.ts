import { describe, expect, it } from 'vitest'
import { hashAccountEmail, normalizeAccountEmail } from './account-hash.js'

describe('account email hash', () => {
  it('treats every spelling of one mailbox as the same account', () => {
    for (const email of ['Nguyen.Van.A@Gmail.com', 'nguyenvana+shop@gmail.com', ' nguyenvana@googlemail.com ']) {
      expect(normalizeAccountEmail(email)).toBe('nguyenvana@gmail.com')
    }
    // Chỉ Gmail bỏ qua dấu chấm.
    expect(normalizeAccountEmail('an.le+1@outlook.com')).toBe('an.le@outlook.com')
    expect(normalizeAccountEmail('+tag@example.com')).toBeNull()
    expect(normalizeAccountEmail('khong-phai-email')).toBeNull()
  })

  it('depends on the secret and never contains the address', () => {
    const hash = hashAccountEmail('a@example.com', 'one')
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hashAccountEmail('A+x@example.com', 'one')).toBe(hash)
    expect(hashAccountEmail('a@example.com', 'two')).not.toBe(hash)
  })
})
