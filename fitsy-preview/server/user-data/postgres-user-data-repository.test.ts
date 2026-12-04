// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'

const USER = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'
const G = (n: number) => `00000000-0000-4000-9000-${String(n).padStart(12, '0')}`

describe('PostgresUserDataRepository: bộ đã lưu và lịch sử đã mặc', () => {
  let test: TestDatabase
  let repository: PostgresUserDataRepository
  beforeEach(async () => {
    test = await createTestDatabase()
    await test.createUser(USER, 'user@example.com')
    await test.createUser(OTHER, 'other@example.com')
    repository = new PostgresUserDataRepository(test.pool)
  })
  afterEach(async () => { await test.close() })

  it('đưa bộ cùng tập món lên đầu thay vì tạo bản trùng, và chỉ giữ số bộ mới nhất', async () => {
    await repository.addSavedLook(USER, [G(1), G(2)], 3)
    await repository.addSavedLook(USER, [G(3), G(4)], 3)
    await repository.addSavedLook(USER, [G(5), G(6)], 3)
    const moved = await repository.addSavedLook(USER, [G(2), G(1)], 3)
    expect(moved.map((look) => look.garmentIds)).toEqual([[G(2), G(1)], [G(5), G(6)], [G(3), G(4)]])

    const trimmed = await repository.addSavedLook(USER, [G(7), G(8)], 3)
    expect(trimmed.map((look) => look.garmentIds)).toEqual([[G(7), G(8)], [G(2), G(1)], [G(5), G(6)]])
    expect(await repository.listSavedLooks(USER)).toEqual(trimmed)
    expect(await repository.listSavedLooks(OTHER)).toEqual([])

    expect(await repository.deleteSavedLook(OTHER, trimmed[0]!.id)).toBe(false)
    expect(await repository.deleteSavedLook(USER, trimmed[0]!.id)).toBe(true)
    expect((await repository.listSavedLooks(USER)).map((look) => look.garmentIds)).toEqual([[G(2), G(1)], [G(5), G(6)]])
  })

  it('bộ cũ chuyển từ máy lên giữ đúng lúc lưu, nên không đẩy bộ mới hơn ra khi đầy', async () => {
    await repository.addSavedLook(USER, [G(1), G(2)], 2)
    await repository.addSavedLook(USER, [G(3), G(4)], 2)
    const full = await repository.addSavedLook(USER, [G(5), G(6)], 2, '2020-01-01T00:00:00.000Z')
    expect(full.map((look) => look.garmentIds)).toEqual([[G(3), G(4)], [G(1), G(2)]])

    const roomy = await repository.addSavedLook(USER, [G(5), G(6)], 3, '2020-01-01T00:00:00.000Z')
    expect(roomy.map((look) => look.garmentIds)).toEqual([[G(3), G(4)], [G(1), G(2)], [G(5), G(6)]])
    expect(roomy[2]!.createdAt).toBe('2020-01-01T00:00:00.000Z')
  })

  it('không tạo bản trùng khi lưu cùng một bộ đồng thời', async () => {
    await Promise.all([1, 2, 3].map(() => repository.addSavedLook(USER, [G(1), G(2)], 8)))
    expect(await repository.listSavedLooks(USER)).toHaveLength(1)
  })

  it('ghi đè bộ đã mặc theo ngày, bỏ ngày quá cũ và xoá riêng một ngày', async () => {
    await repository.setWornDay(USER, '2026-11-20', [G(9)], '2026-11-18')
    await repository.setWornDay(USER, '2026-11-24', [G(1), G(2)], '2026-11-18')
    await repository.setWornDay(USER, '2026-11-24', [G(3), G(4)], '2026-11-18')
    expect(await repository.listWornLog(USER, '2026-11-18')).toEqual([
      expect.objectContaining({ date: '2026-11-24', garmentIds: [G(3), G(4)] }),
      expect.objectContaining({ date: '2026-11-20', garmentIds: [G(9)] }),
    ])
    expect((await repository.listWornLog(USER, '2026-11-21')).map((day) => day.date)).toEqual(['2026-11-24'])

    await repository.setWornDay(USER, '2026-11-25', [G(5)], '2026-11-22')
    expect((await repository.listWornLog(USER, '2000-01-01')).map((day) => day.date)).toEqual(['2026-11-25', '2026-11-24'])
    expect(await repository.listWornLog(OTHER, '2000-01-01')).toEqual([])

    expect(await repository.clearWornDay(USER, '2026-11-25')).toBe(true)
    expect(await repository.clearWornDay(USER, '2026-11-25')).toBe(false)
    expect((await repository.listWornLog(USER, '2000-01-01')).map((day) => day.date)).toEqual(['2026-11-24'])
  })

  it('xoá toàn bộ dữ liệu người dùng, và xoá tài khoản thì cascade', async () => {
    await repository.addSavedLook(USER, [G(1), G(2)], 8)
    await repository.setWornDay(USER, '2026-11-24', [G(1)], '2026-11-18')
    await repository.addSavedLook(OTHER, [G(1), G(2)], 8)
    await repository.setWornDay(OTHER, '2026-11-24', [G(1)], '2026-11-18')
    await repository.clearAllUserData(USER)
    expect(await repository.listSavedLooks(USER)).toEqual([])
    expect(await repository.listWornLog(USER, '2000-01-01')).toEqual([])
    expect(await repository.listSavedLooks(OTHER)).toHaveLength(1)

    await test.db.query('delete from auth.users where id = $1', [OTHER])
    expect(await repository.listSavedLooks(OTHER)).toEqual([])
    expect(await repository.listWornLog(OTHER, '2000-01-01')).toEqual([])
  })
})
