// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'

// Migration 036: trigger auth.users chỉ tạo hồ sơ khi INSERT và không ghi đè tên người dùng đã đặt.
describe('trigger đồng bộ auth.users -> profiles (migration 036)', () => {
  const USER = '00000000-0000-4000-8000-0000000000e1'
  const CUSTOM = 'Tên đã đặt'
  let test: TestDatabase

  const profile = async () => (await test.db.query<{ display_name: string; email: string }>(
    'select display_name, email from profiles where id = $1', [USER])).rows[0]
  const setMeta = (meta: Record<string, unknown>) =>
    test.db.query('update auth.users set raw_user_meta_data = $2::jsonb where id = $1', [USER, JSON.stringify(meta)])

  beforeEach(async () => {
    test = await createTestDatabase()
    await test.db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',
      [USER, 'trigger@example.com', JSON.stringify({ display_name: 'Tên ban đầu' })])
  })
  afterEach(async () => { await test.close() })

  it('INSERT với display_name tạo hồ sơ đúng tên và email', async () => {
    expect(await profile()).toEqual({ display_name: 'Tên ban đầu', email: 'trigger@example.com' })
  })

  it('UPDATE chỉ thêm/đổi full_name hoặc name không ghi đè tên đã đặt', async () => {
    await test.db.query('update profiles set display_name = $2 where id = $1', [USER, CUSTOM])
    await setMeta({ display_name: 'Tên ban đầu', full_name: 'Google Full Name' })
    expect((await profile()).display_name).toBe(CUSTOM)
    await setMeta({ display_name: 'Tên ban đầu', full_name: 'Tên khác', name: 'Name Khác' })
    expect((await profile()).display_name).toBe(CUSTOM)
  })

  it('đổi email thì profiles.email đổi theo, tên giữ nguyên', async () => {
    await test.db.query('update profiles set display_name = $2 where id = $1', [USER, CUSTOM])
    await test.db.query("update auth.users set email = 'moi@example.com' where id = $1", [USER])
    expect(await profile()).toEqual({ display_name: CUSTOM, email: 'moi@example.com' })
  })

  it('đổi raw_user_meta_data.display_name sang giá trị hợp lệ thì tên hồ sơ đổi theo', async () => {
    await setMeta({ display_name: '  Tên mới  ' })
    expect((await profile()).display_name).toBe('Tên mới')
  })

  it('display_name mới chỉ 1 ký tự thì hồ sơ không đổi', async () => {
    await test.db.query('update profiles set display_name = $2 where id = $1', [USER, CUSTOM])
    await setMeta({ display_name: 'A' })
    expect((await profile()).display_name).toBe(CUSTOM)
  })
})
