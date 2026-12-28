import { describe, expect, it } from 'vitest'
import type { PersonImageRecord } from './person-image.js'
import { SqliteUserDataRepository } from './sqlite-user-data-repository.js'

const userId = 'user-1'

const personImage: PersonImageRecord = {
  id: 'current',
  imageKey: 'person.jpg',
  width: 683,
  height: 1024,
  warnings: [],
  createdAt: '2026-01-01T00:00:00.000Z',
}

describe('SqliteUserDataRepository', () => {
  it('thay ảnh hiện tại và giữ ảnh cũ trong lịch sử thay vì trả về để dọn', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    expect(repository.upsertPersonImage(userId, personImage)).toEqual([])
    expect(repository.getPersonImage(userId)).toEqual(personImage)
    expect(repository.getPersonImage('user-2')).toBeNull()
    expect(repository.upsertPersonImage(userId, { ...personImage, imageKey: 'person-new.jpg' })).toEqual([])
    expect(repository.getPersonImage(userId)?.imageKey).toBe('person-new.jpg')
    expect(repository.isImageKeySaved(userId, 'person.jpg')).toBe(true)
    repository.close()
  })

  it('bộ đồ phối lại: lưu ảnh chụp món KOC và nguồn cảm hứng, góc sau không ghi đè', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    const kocItems = [{ postId: 'post-1', position: 0, productId: 'product-1', label: 'Áo', title: 'Áo thun', imageUrl: null, category: null }]
    const base = { id: 'outfit-1', frontImageUrl: '/uploads/f.webp', frontImageKey: 'f.webp', backImageUrl: null, backImageKey: null, garmentIds: ['g1'], createdAt: '2026-01-01T00:00:00.000Z' }
    expect(repository.saveOutfitIfBelowLimit(userId, { ...base, kocItems, inspirationPostId: 'post-1', inspirationCredit: true }, 10)).toBe(true)
    repository.saveOutfitIfBelowLimit(userId, { ...base, backImageUrl: '/uploads/b.webp', backImageKey: 'b.webp' }, 10)
    expect(repository.listSavedOutfits(userId)[0]).toMatchObject({ backImageUrl: '/uploads/b.webp', kocItems, inspirationPostId: 'post-1', inspirationCredit: true })
    expect(repository.setInspirationCredit(userId, 'outfit-1', false)).toBe(true)
    expect(repository.setInspirationCredit('user-2', 'outfit-1', true)).toBe(false)
    expect(repository.listSavedOutfits(userId)[0]?.inspirationCredit).toBe(false)
    // Bộ đồ thường: không có nguồn, không bật được ghi nguồn.
    repository.saveOutfit(userId, { ...base, id: 'outfit-2', frontImageUrl: '/uploads/g.webp' })
    expect(repository.listSavedOutfits(userId).find(item => item.id === 'outfit-2')).toMatchObject({ kocItems: [], inspirationPostId: null, inspirationCredit: false })
    expect(repository.setInspirationCredit(userId, 'outfit-2', true)).toBe(false)
    // Chưa có bảng koc_posts (tệp thử): không có nguồn nào.
    expect(repository.inspirationSources(['post-1'])).toEqual({})
    repository.close()
  })

  it('xoá toàn bộ dữ liệu người dùng', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.upsertPersonImage(userId, personImage)
    expect(repository.clearAllUserData(userId).personImageKey).toBe('person.jpg')
    expect(repository.getPersonImage(userId)).toBeNull()
    repository.close()
  })

  it('chỉ xoá ảnh người và giữ nguyên kết quả cùng outfit đã tạo', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.upsertPersonImage(userId, personImage)
    repository.upsertTryOnResult(userId, {
      angle: 'front',
      imageUrl: '/uploads/result-front.webp',
      imageKey: 'result-front.webp',
      createdAt: '2026-01-02T00:00:00.000Z',
    })
    repository.saveOutfit(userId, {
      id: 'outfit-kept',
      frontImageUrl: '/uploads/outfit-front.webp',
      frontImageKey: 'outfit-front.webp',
      backImageUrl: null,
      backImageKey: null,
      garmentIds: ['shirt-1'],
      createdAt: '2026-01-03T00:00:00.000Z',
    })

    expect(repository.deletePersonImage(userId)).toBe('person.jpg')
    expect(repository.getPersonImage(userId)).toBeNull()
    expect(repository.listTryOnResults(userId)).toHaveLength(1)
    expect(repository.listSavedOutfits(userId)).toHaveLength(1)
    expect(repository.deletePersonImage(userId)).toBeNull()
    repository.close()
  })

  it('lưu kết quả theo từng góc và làm trống ô kết quả khi đổi ảnh người', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.upsertPersonImage(userId, personImage)
    repository.upsertTryOnResult(userId, {
      angle: 'front',
      imageUrl: '/front.svg',
      imageKey: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(repository.listTryOnResults(userId)).toHaveLength(1)
    expect(repository.listTryOnResults('user-2')).toEqual([])
    repository.upsertPersonImage(userId, { ...personImage, imageKey: 'person-new.jpg' })
    expect(repository.listTryOnResults(userId)).toEqual([])
    repository.close()
  })

  it('xoá riêng kết quả một góc và trả key ảnh để dọn storage', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.upsertTryOnResult(userId, {
      angle: 'front',
      imageUrl: '/uploads/front.webp',
      imageKey: 'front.webp',
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    repository.upsertTryOnResult(userId, {
      angle: 'back',
      imageUrl: '/uploads/back.webp',
      imageKey: 'back.webp',
      createdAt: '2026-01-01T00:00:01.000Z',
    })

    expect(repository.deleteTryOnResult(userId, 'back')).toBe('back.webp')
    expect(repository.listTryOnResults(userId).map((item) => item.angle)).toEqual(['front'])
    expect(repository.deleteTryOnResult(userId, 'back')).toBeNull()
    repository.close()
  })

  it('lưu nhiều bộ ảnh hoàn chỉnh và bảo toàn key ảnh trong lịch sử', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.saveOutfit(userId, {
      id: 'outfit-1',
      frontImageUrl: '/uploads/front.png',
      frontImageKey: 'front.png',
      backImageUrl: '/uploads/back.png',
      backImageKey: 'back.png',
      garmentIds: ['shirt-1', 'pants-1'],
      createdAt: '2026-01-02T00:00:00.000Z',
    })

    expect(repository.listSavedOutfits(userId)).toHaveLength(1)
    expect(repository.listSavedOutfits('user-2')).toEqual([])
    expect(repository.isImageKeySaved(userId, 'front.png')).toBe(true)
    expect(repository.deleteSavedOutfit(userId, 'outfit-1')?.backImageKey).toBe('back.png')
    expect(repository.listSavedOutfits(userId)).toEqual([])
    repository.close()
  })

  it('đếm và phân trang outfit theo thứ tự mới nhất', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    for (const [id, createdAt] of [['old', '2026-01-01T00:00:00.000Z'], ['new', '2026-01-02T00:00:00.000Z']]) {
      repository.saveOutfit(userId, {
        id,
        frontImageUrl: `/uploads/${id}.webp`,
        frontImageKey: `${id}.webp`,
        backImageUrl: null,
        backImageKey: null,
        garmentIds: [],
        createdAt,
      })
    }
    expect(repository.countSavedOutfits(userId)).toBe(2)
    expect(repository.listSavedOutfits(userId, { limit: 1, offset: 0 }).map(item => item.id)).toEqual(['new'])
    expect(repository.listSavedOutfits(userId, { limit: 1, offset: 1 }).map(item => item.id)).toEqual(['old'])
    repository.close()
  })

  it('lưu bộ một ảnh rồi cập nhật ảnh sau vào đúng mục', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    const frontOnly = {
      id: 'outfit-pending',
      frontImageUrl: '/uploads/front-only.png',
      frontImageKey: 'front-only.png',
      backImageUrl: null,
      backImageKey: null,
      garmentIds: ['shirt-1'],
      createdAt: '2026-01-03T00:00:00.000Z',
    }
    repository.saveOutfit(userId, frontOnly)

    const pending = repository.findPendingOutfit(userId, frontOnly.frontImageUrl)
    expect(pending?.id).toBe(frontOnly.id)
    expect(repository.listSavedOutfits(userId)[0]?.backImageUrl).toBeNull()

    repository.saveOutfit(userId, {
      ...frontOnly,
      backImageUrl: '/uploads/back-later.png',
      backImageKey: 'back-later.png',
    })
    expect(repository.listSavedOutfits(userId)).toHaveLength(1)
    expect(repository.listSavedOutfits(userId)[0]?.backImageUrl).toBe('/uploads/back-later.png')
    expect(repository.findPendingOutfit(userId, frontOnly.frontImageUrl)).toBeNull()
    repository.close()
  })

  it('giới hạn số bộ đã lưu nhưng vẫn cho cập nhật bộ hiện có', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    const first = {
      id: 'outfit-1',
      frontImageUrl: '/uploads/front-1.png',
      frontImageKey: 'front-1.png',
      backImageUrl: null,
      backImageKey: null,
      garmentIds: ['shirt-1'],
      createdAt: '2026-01-03T00:00:00.000Z',
    }
    expect(repository.saveOutfitIfBelowLimit(userId, first, 1)).toBe(true)
    expect(repository.saveOutfitIfBelowLimit(userId, { ...first, backImageUrl: '/uploads/back-1.png' }, 1)).toBe(true)
    expect(repository.saveOutfitIfBelowLimit(userId, { ...first, id: 'outfit-2' }, 1)).toBe(false)
    expect(repository.listSavedOutfits(userId)).toHaveLength(1)
    repository.close()
  })

  it('lưu bộ từ gợi ý: cùng tập món thì đưa lên đầu, đầy thì bỏ bộ cũ nhất', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.addSavedLook(userId, ['a', 'b'], 3)
    repository.addSavedLook(userId, ['c', 'd'], 3)
    repository.addSavedLook(userId, ['e', 'f'], 3)
    const moved = repository.addSavedLook(userId, ['b', 'a'], 3)
    expect(moved.map((look) => look.garmentIds)).toEqual([['b', 'a'], ['e', 'f'], ['c', 'd']])
    expect(new Set(moved.map((look) => look.id)).size).toBe(3)

    const trimmed = repository.addSavedLook(userId, ['g', 'h', 'g'], 3)
    expect(trimmed.map((look) => look.garmentIds)).toEqual([['g', 'h'], ['b', 'a'], ['e', 'f']])
    expect(repository.listSavedLooks('user-2')).toEqual([])

    expect(repository.deleteSavedLook('user-2', trimmed[0]!.id)).toBe(false)
    expect(repository.deleteSavedLook(userId, trimmed[0]!.id)).toBe(true)
    expect(repository.listSavedLooks(userId).map((look) => look.garmentIds)).toEqual([['b', 'a'], ['e', 'f']])
    repository.close()
  })

  it('bộ cũ chuyển từ máy lên giữ đúng lúc lưu: không đẩy bộ mới hơn ra, không lùi bộ đã có', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.addSavedLook(userId, ['a', 'b'], 2)
    repository.addSavedLook(userId, ['c', 'd'], 2)
    // Đầy: bộ cũ hơn mọi bộ đang có bị bỏ, hai bộ trên tài khoản còn nguyên.
    const full = repository.addSavedLook(userId, ['e', 'f'], 2, '2020-01-01T00:00:00.000Z')
    expect(full.map((look) => look.garmentIds)).toEqual([['c', 'd'], ['a', 'b']])

    // Còn chỗ: xếp theo lúc lưu thật, không lên đầu.
    const roomy = repository.addSavedLook(userId, ['e', 'f'], 3, '2020-01-01T00:00:00.000Z')
    expect(roomy.map((look) => look.garmentIds)).toEqual([['c', 'd'], ['a', 'b'], ['e', 'f']])
    expect(roomy[2]!.createdAt).toBe('2020-01-01T00:00:00.000Z')

    // Bộ đã có không bị lùi về quá khứ; thời điểm ở tương lai coi như vừa lưu.
    const kept = repository.addSavedLook(userId, ['b', 'a'], 3, '2019-01-01T00:00:00.000Z')
    expect(kept.map((look) => look.garmentIds)).toEqual([['c', 'd'], ['b', 'a'], ['e', 'f']])
    const future = repository.addSavedLook(userId, ['e', 'f'], 3, '2999-01-01T00:00:00.000Z')
    expect(future[0]!.garmentIds).toEqual(['e', 'f'])
    expect(Date.parse(future[0]!.createdAt)).toBeLessThan(Date.parse('2999-01-01T00:00:00.000Z'))
    repository.close()
  })

  it('ghi đè bộ đã mặc theo ngày, bỏ ngày quá cũ và xoá riêng một ngày', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.setWornDay(userId, '2026-11-20', ['old'], '2026-11-18')
    repository.setWornDay(userId, '2026-11-24', ['a', 'b'], '2026-11-18')
    repository.setWornDay(userId, '2026-11-24', ['c', 'd'], '2026-11-18')
    expect(repository.listWornLog(userId, '2026-11-18')).toEqual([
      expect.objectContaining({ date: '2026-11-24', garmentIds: ['c', 'd'] }),
      expect.objectContaining({ date: '2026-11-20', garmentIds: ['old'] }),
    ])
    expect(repository.listWornLog(userId, '2026-11-21').map((day) => day.date)).toEqual(['2026-11-24'])

    repository.setWornDay(userId, '2026-11-25', ['e'], '2026-11-22')
    expect(repository.listWornLog(userId, '2000-01-01').map((day) => day.date)).toEqual(['2026-11-25', '2026-11-24'])
    expect(repository.listWornLog('user-2', '2000-01-01')).toEqual([])

    expect(repository.clearWornDay(userId, '2026-11-25')).toBe(true)
    expect(repository.clearWornDay(userId, '2026-11-25')).toBe(false)
    expect(repository.listWornLog(userId, '2000-01-01').map((day) => day.date)).toEqual(['2026-11-24'])
    repository.close()
  })

  it('xoá toàn bộ dữ liệu cũng xoá bộ đã lưu và lịch sử đã mặc', () => {
    const repository = new SqliteUserDataRepository(':memory:')
    repository.addSavedLook(userId, ['a', 'b'], 8)
    repository.setWornDay(userId, '2026-11-24', ['a'], '2026-11-18')
    repository.addSavedLook('user-2', ['a', 'b'], 8)
    repository.clearAllUserData(userId)
    expect(repository.listSavedLooks(userId)).toEqual([])
    expect(repository.listWornLog(userId, '2000-01-01')).toEqual([])
    expect(repository.listSavedLooks('user-2')).toHaveLength(1)
    repository.close()
  })
})
