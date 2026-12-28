import { describe, expect, it } from 'vitest'
import { appReturnLink } from './app-return'

const order = '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f'

describe('appReturnLink', () => {
  it('dựng link mở app từ lượt quay về của app', () => {
    expect(appReturnLink('/goi-dang-ky', `?payment=pending&order=${order}&app=1`)).toBe(`fitsy://plans?payment=pending&order=${order}`)
    expect(appReturnLink('/goi-dang-ky/', `?payment=cancelled&order=${order}&app=1`)).toBe(`fitsy://plans?payment=cancelled&order=${order}`)
  })

  it('bỏ qua lượt quay về của web và tham số lạ', () => {
    expect(appReturnLink('/goi-dang-ky', `?payment=pending&order=${order}`)).toBeNull()
    expect(appReturnLink('/khac', `?payment=pending&order=${order}&app=1`)).toBeNull()
    expect(appReturnLink('/goi-dang-ky', '?payment=pending&order=https://evil.example.com&app=1')).toBeNull()
    expect(appReturnLink('/goi-dang-ky', `?payment=paid&order=${order}&app=1`)).toBeNull()
  })
})
