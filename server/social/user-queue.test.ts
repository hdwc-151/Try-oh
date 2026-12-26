// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { UserQueue } from './user-queue.js'

describe('UserQueue', () => {
  it('runs one task per user at a time, in order, and refuses when too many wait', async () => {
    const queue = new UserQueue(1)
    const started: string[] = []
    let finish = () => {}
    const first = queue.run('a', () => { started.push('a1'); return new Promise<string>(resolve => { finish = () => resolve('done') }) })
    const second = queue.run('a', async () => { started.push('a2'); return 'second' })
    await expect(queue.run('a', async () => 'third')).rejects.toMatchObject({ statusCode: 429 })
    expect(await queue.run('b', async () => { started.push('b1'); return 'other' })).toBe('other')
    expect(started).toEqual(['a1', 'b1'])
    finish()
    expect(await Promise.all([first, second])).toEqual(['done', 'second'])
    expect(await queue.run('a', async () => 'again')).toBe('again')
  })

  it('keeps going after a task fails', async () => {
    const queue = new UserQueue(2)
    const failed = queue.run('a', async () => { throw new Error('lỗi') })
    const next = queue.run('a', async () => 'ok')
    await expect(failed).rejects.toThrow('lỗi')
    expect(await next).toBe('ok')
  })
})
