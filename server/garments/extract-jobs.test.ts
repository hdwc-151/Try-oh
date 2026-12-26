import { describe, expect, it } from 'vitest'
import { AuthError } from '../auth/auth-service.js'
import { ExtractJobRegistry } from './extract-jobs.js'

const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('ExtractJobRegistry', () => {
  it('chạy nền, trả kết quả cho đúng chủ lượt', async () => {
    const jobs = new ExtractJobRegistry<{ items: string[] }>()
    let finish!: (value: { items: string[] }) => void
    const id = jobs.start('user-1', () => new Promise((resolve) => { finish = resolve }))
    expect(jobs.get('user-1', id)).toEqual({ status: 'running' })
    expect(jobs.get('user-2', id)).toBeNull()
    finish({ items: ['áo'] })
    await settle()
    expect(jobs.get('user-1', id)).toEqual({ status: 'done', result: { items: ['áo'] } })
  })

  it('lỗi đã biết giữ mã và lời nhắn cho người dùng', async () => {
    const jobs = new ExtractJobRegistry<object>()
    const id = jobs.start('user-1', async () => { throw new AuthError(402, 'Bạn đã dùng hết lượt tạo ảnh.') })
    await settle()
    expect(jobs.get('user-1', id)).toEqual({ status: 'failed', statusCode: 402, message: 'Bạn đã dùng hết lượt tạo ảnh.' })
  })

  it('lượt treo quá lâu thành lỗi; kết quả hết hạn thì xoá', async () => {
    let now = 0
    const jobs = new ExtractJobRegistry<object>(() => now)
    const stuck = jobs.start('user-1', () => new Promise(() => {}))
    now = 16 * 60 * 1000
    expect(jobs.get('user-1', stuck)).toMatchObject({ status: 'failed', statusCode: 504 })
    now += 61 * 60 * 1000
    expect(jobs.get('user-1', stuck)).toBeNull()
  })
})
