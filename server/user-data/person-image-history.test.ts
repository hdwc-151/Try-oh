// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { MAX_PERSON_IMAGE_HISTORY, type PersonImageRecord } from './person-image.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'
import { SqliteUserDataRepository } from './sqlite-user-data-repository.js'
import type { TryOnResultRecord } from './try-on-result.js'
import type { UserDataRepository } from './user-data-repository.js'

const USER = '00000000-0000-4000-8000-000000000001'
const OTHER = '00000000-0000-4000-8000-000000000002'

const photo = (n: number): PersonImageRecord => ({
  id: 'current', imageKey: `person-${n}.webp`, width: 683, height: 1024, warnings: [],
  createdAt: new Date(Date.UTC(2026, 0, n)).toISOString(),
})
const result = (angle: TryOnResultRecord['angle'], key: string): TryOnResultRecord => ({
  angle, imageUrl: `/uploads/${key}`, imageKey: key, createdAt: '2026-02-01T00:00:00.000Z',
})

type Setup = { repository: UserDataRepository; close: () => Promise<void> | void }

const backends: Array<[string, () => Promise<Setup>]> = [
  ['SQLite', async () => {
    const repository = new SqliteUserDataRepository(':memory:')
    return { repository, close: () => repository.close() }
  }],
  ['PostgreSQL', async () => {
    const test: TestDatabase = await createTestDatabase()
    await test.createUser(USER, 'user@example.com')
    await test.createUser(OTHER, 'other@example.com')
    return { repository: new PostgresUserDataRepository(test.pool), close: () => test.close() }
  }],
]

describe.each(backends)('lịch sử ảnh toàn thân (%s)', (_name, setup) => {
  let current: Setup | null = null
  const open = async () => (current = await setup()).repository
  afterEach(async () => { await current?.close(); current = null })

  it('quay lại ảnh cũ thì kết quả thử đồ của ảnh đó hiện lại', async () => {
    const repository = await open()
    await repository.upsertPersonImage(USER, photo(1))
    await repository.upsertTryOnResult(USER, result('front', 'gen-a-front.webp'))
    await repository.upsertTryOnResult(USER, result('back', 'gen-a-back.webp'))

    await repository.upsertPersonImage(USER, photo(2))
    expect(await repository.listTryOnResults(USER)).toEqual([])
    await repository.upsertTryOnResult(USER, result('front', 'gen-b-front.webp'))

    const history = await repository.listPersonImageHistory(USER)
    expect(history.map((item) => [item.imageKey, item.active])).toEqual([['person-2.webp', true], ['person-1.webp', false]])
    const first = history.find((item) => item.imageKey === 'person-1.webp')!
    expect(first.results.map((item) => item.imageKey).sort()).toEqual(['gen-a-back.webp', 'gen-a-front.webp'])

    expect((await repository.activatePersonImage(USER, first.id))?.imageKey).toBe('person-1.webp')
    expect((await repository.getPersonImage(USER))?.imageKey).toBe('person-1.webp')
    expect((await repository.listTryOnResults(USER)).map((item) => item.imageKey).sort()).toEqual(['gen-a-back.webp', 'gen-a-front.webp'])

    // Photo 2 keeps its own result for the next switch back.
    const second = (await repository.listPersonImageHistory(USER)).find((item) => item.imageKey === 'person-2.webp')!
    expect(second.active).toBe(false)
    expect(second.results.map((item) => item.imageKey)).toEqual(['gen-b-front.webp'])
    // A restored result lives only in try_on_images, never twice.
    expect((await repository.listPersonImageHistory(USER)).find((item) => item.active)?.results).toEqual([])
  })

  it('thêm cảnh báo cho đúng ảnh, chọn lại ảnh thì cảnh báo vẫn còn', async () => {
    const repository = await open()
    await repository.upsertPersonImage(USER, { ...photo(1), warnings: ['Ảnh khá vuông'] })
    await repository.addPersonImageWarning(USER, 'person-1.webp', 'face:none')
    await repository.addPersonImageWarning(OTHER, 'person-1.webp', 'face:many')
    expect((await repository.getPersonImage(USER))?.warnings).toEqual(['Ảnh khá vuông', 'face:none'])

    await repository.upsertPersonImage(USER, photo(2))
    expect((await repository.getPersonImage(USER))?.warnings).toEqual([])
    const first = (await repository.listPersonImageHistory(USER)).find((item) => item.imageKey === 'person-1.webp')!
    expect((await repository.activatePersonImage(USER, first.id))?.warnings).toEqual(['Ảnh khá vuông', 'face:none'])
  })

  it(`chỉ giữ ${MAX_PERSON_IMAGE_HISTORY} ảnh và trả khoá của ảnh bị bỏ cùng kết quả của nó`, async () => {
    const repository = await open()
    await repository.upsertPersonImage(USER, photo(1))
    await repository.upsertTryOnResult(USER, result('front', 'gen-1.webp'))
    for (let n = 2; n <= MAX_PERSON_IMAGE_HISTORY; n += 1) {
      expect(await repository.upsertPersonImage(USER, photo(n))).toEqual([])
    }
    const dropped = await repository.upsertPersonImage(USER, photo(MAX_PERSON_IMAGE_HISTORY + 1))
    expect(dropped.sort()).toEqual(['gen-1.webp', 'person-1.webp'])

    const history = await repository.listPersonImageHistory(USER)
    expect(history).toHaveLength(MAX_PERSON_IMAGE_HISTORY)
    expect(history[0]).toMatchObject({ imageKey: `person-${MAX_PERSON_IMAGE_HISTORY + 1}.webp`, active: true })
    expect(await repository.isImageKeySaved(USER, 'person-1.webp')).toBe(false)
    expect(await repository.isImageKeySaved(USER, 'person-2.webp')).toBe(true)
  })

  it('dùng lại một ảnh thì nó không bị bỏ trước những ảnh lâu không dùng', async () => {
    const repository = await open()
    for (let n = 1; n <= MAX_PERSON_IMAGE_HISTORY; n += 1) await repository.upsertPersonImage(USER, photo(n))
    const oldest = (await repository.listPersonImageHistory(USER)).find((item) => item.imageKey === 'person-1.webp')!
    await repository.activatePersonImage(USER, oldest.id)
    const dropped = await repository.upsertPersonImage(USER, photo(MAX_PERSON_IMAGE_HISTORY + 1))
    expect(dropped).toEqual(['person-2.webp'])
    expect((await repository.listPersonImageHistory(USER)).map((item) => item.imageKey)).toContain('person-1.webp')
  })

  it('xoá một ảnh trong lịch sử trả về khoá cần dọn, xoá ảnh đang dùng thì không còn ảnh hiện tại', async () => {
    const repository = await open()
    await repository.upsertPersonImage(USER, photo(1))
    await repository.upsertTryOnResult(USER, result('front', 'gen-1.webp'))
    await repository.upsertPersonImage(USER, photo(2))
    const [active, old] = await repository.listPersonImageHistory(USER)

    expect((await repository.deletePersonImageHistory(USER, old!.id))?.sort()).toEqual(['gen-1.webp', 'person-1.webp'])
    expect(await repository.deletePersonImageHistory(USER, old!.id)).toBeNull()
    expect(await repository.deletePersonImageHistory(OTHER, active!.id)).toBeNull()

    expect(await repository.deletePersonImageHistory(USER, active!.id)).toEqual(['person-2.webp'])
    expect(await repository.getPersonImage(USER)).toBeNull()
    expect(await repository.listPersonImageHistory(USER)).toEqual([])
  })

  it('không cho người khác chọn lại ảnh, và xoá dữ liệu thì trả hết khoá trong lịch sử', async () => {
    const repository = await open()
    await repository.upsertPersonImage(USER, photo(1))
    await repository.upsertTryOnResult(USER, result('front', 'gen-1.webp'))
    await repository.upsertPersonImage(USER, photo(2))
    const old = (await repository.listPersonImageHistory(USER)).find((item) => !item.active)!
    expect(await repository.activatePersonImage(OTHER, old.id)).toBeNull()
    expect(await repository.listPersonImageHistory(OTHER)).toEqual([])

    const deleted = await repository.clearAllUserData(USER)
    expect(deleted.historyImageKeys.sort()).toEqual(['gen-1.webp', 'person-1.webp', 'person-2.webp'])
    expect(await repository.listPersonImageHistory(USER)).toEqual([])
  })

  it('xoá ảnh đang dùng cũng bỏ nó khỏi lịch sử', async () => {
    const repository = await open()
    await repository.upsertPersonImage(USER, photo(1))
    await repository.upsertPersonImage(USER, photo(2))
    expect(await repository.deletePersonImage(USER)).toBe('person-2.webp')
    expect((await repository.listPersonImageHistory(USER)).map((item) => item.imageKey)).toEqual(['person-1.webp'])
  })
})
