// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestDatabase, type TestDatabase } from '../__tests__/pglite-pool.js'
import { PostgresUserDataRepository } from './postgres-user-data-repository.js'
import { MAX_IMPRESSIONS_PER_USER } from './user-data-repository.js'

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

  it('bộ đồ phối lại: lưu ảnh chụp món KOC và nguồn cảm hứng, góc sau không ghi đè, đọc tên KOC', async () => {
    const KOC = '00000000-0000-4000-8000-000000000003'
    const POST = '00000000-0000-4000-a000-000000000001'
    const OUTFIT = '00000000-0000-4000-b000-000000000001'
    await test.createUser(KOC, 'koc@example.com', 'Linh KOC')
    await test.db.query("insert into koc_posts(id, owner_id, image_urls, status, published_at) values($1, $2, array['/uploads/k.webp'], 'published', now())", [POST, KOC])
    const kocItems = [{ postId: POST, position: 2, productId: G(9), label: 'Chân váy', title: 'Chân váy xếp ly', imageUrl: 'https://down-vn.img.susercontent.com/file/a', category: 'bottoms' as const }]
    const base = { id: OUTFIT, frontImageUrl: '/uploads/f.webp', frontImageKey: 'f.webp', backImageUrl: null, backImageKey: null, garmentIds: [], createdAt: '2026-01-01T00:00:00.000Z' }
    expect(await repository.saveOutfitIfBelowLimit(USER, { ...base, kocItems, inspirationPostId: POST, inspirationCredit: false }, 10)).toBe(true)
    // Góc sau không gửi cột KOC: giữ nguyên.
    await repository.saveOutfitIfBelowLimit(USER, { ...base, backImageUrl: '/uploads/b.webp', backImageKey: 'b.webp' }, 10)
    const [saved] = await repository.listSavedOutfits(USER)
    expect(saved).toMatchObject({ backImageUrl: '/uploads/b.webp', kocItems, inspirationPostId: POST, inspirationCredit: false })
    expect(await repository.findPendingOutfit(USER, '/uploads/f.webp')).toBeNull()

    expect(await repository.setInspirationCredit(USER, OUTFIT, true)).toBe(true)
    expect(await repository.setInspirationCredit(OTHER, OUTFIT, true)).toBe(false)
    expect((await repository.listSavedOutfits(USER))[0]?.inspirationCredit).toBe(true)
    expect(await repository.inspirationSources([POST, 'bad'])).toEqual({ [POST]: { kocId: KOC, kocName: 'Linh KOC', published: true } })

    // Bài nguồn bị xoá: cột về null (on delete set null), không còn ghi nguồn.
    await test.db.query('delete from koc_posts where id = $1', [POST])
    expect((await repository.listSavedOutfits(USER))[0]).toMatchObject({ inspirationPostId: null, inspirationCredit: false, kocItems })
    expect(await repository.setInspirationCredit(USER, OUTFIT, true)).toBe(false)
    // Ghi bộ đồ trỏ tới bài không còn: lưu null thay vì lỗi khoá ngoại.
    await repository.saveOutfit(USER, { ...base, id: '00000000-0000-4000-b000-000000000002', frontImageUrl: '/uploads/g.webp', kocItems: [], inspirationPostId: POST, inspirationCredit: true })
    expect((await repository.listSavedOutfits(USER)).find(item => item.frontImageUrl === '/uploads/g.webp')?.inspirationPostId).toBeNull()
  })

  it('lượt gợi ý: chỉ giữ số lượt mới nhất của mỗi người', async () => {
    for (const id of [USER, OTHER]) {
      await test.db.query("insert into recommendation_impressions(user_id, vibe, shown, created_at) select $1::uuid, 'everyday', 1, now() - n * interval '1 minute' from generate_series(1, 600) n", [id])
    }
    await repository.addRecommendationImpression(USER, { vibe: 'smart', shown: 2, outfitIds: null, excluded: 0 }, '1970-01-01T00:00:00.000Z')
    const rows = (await test.db.query<{ user_id: string; total: number; newest: number }>(
      "select user_id, count(*)::int as total, (count(*) filter (where vibe = 'smart'))::int as newest from recommendation_impressions group by user_id order by user_id")).rows
    expect(rows).toEqual([
      { user_id: USER, total: MAX_IMPRESSIONS_PER_USER, newest: 1 },
      { user_id: OTHER, total: 600, newest: 0 },
    ])
  })

  it('hồ sơ gu: chưa lưu trả null, lưu rồi đọc lại và ghi đè', async () => {
    expect(await repository.getStyleProfile(USER)).toBeNull()
    const profile = { favoriteStyles: ['office' as const], favoriteColors: ['navy' as const], bannedStyles: [], bannedColors: ['red' as const], comfortPriority: 4 as const }
    expect(await repository.saveStyleProfile(USER, profile)).toEqual(profile)
    expect(await repository.getStyleProfile(USER)).toEqual(profile)
    const changed = { ...profile, comfortPriority: 2 as const }
    await repository.saveStyleProfile(USER, changed)
    expect(await repository.getStyleProfile(USER)).toEqual(changed)
    expect(await repository.getStyleProfile(OTHER)).toBeNull()
  })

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
