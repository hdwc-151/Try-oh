import { beforeEach, describe, expect, it } from 'vitest'
import type { KocFeedItem, KocFeedPost } from '../../server/koc/types'
import type { Garment } from '../types/fitting-room'
import { selectedItemCount, useFittingRoomStore } from './useFittingRoomStore'

const shirt: Garment = {
  id: 'shirt-1',
  name: 'Sơ mi trắng',
  category: 'tops',
  frontOriginalUrl: '/original.jpg',
  frontProcessedUrl: '/processed.png',
  backOriginalUrl: null,
  backProcessedUrl: null,
  createdAt: '2026-01-01T00:00:00.000Z',
}

describe('useFittingRoomStore', () => {
  beforeEach(() => {
    useFittingRoomStore.setState({
      activeCategory: 'tops',
      garments: [],
      outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
      isLoadingGarments: false,
      wardrobeError: null,
      personImage: null,
      privacyConsent: false,
    })
  })

  it('thay món đang chọn trong cùng một nhóm', () => {
    const { selectGarment } = useFittingRoomStore.getState()
    selectGarment('tops', 'shirt-1')
    selectGarment('tops', 'shirt-2')
    expect(useFittingRoomStore.getState().outfit.tops).toBe('shirt-2')
  })

  it('bấm lại món đang chọn sẽ bỏ chọn món đó', () => {
    const { selectGarment } = useFittingRoomStore.getState()
    selectGarment('tops', 'shirt-1')
    selectGarment('tops', 'shirt-1')
    expect(useFittingRoomStore.getState().outfit.tops).toBeNull()
  })

  it('cho phép chọn áo trong và áo khoác cùng lúc', () => {
    const { selectGarment } = useFittingRoomStore.getState()
    selectGarment('tops', 'shirt-1')
    selectGarment('outerwear', 'jacket-1')
    expect(useFittingRoomStore.getState().outfit.tops).toBe('shirt-1')
    expect(useFittingRoomStore.getState().outfit.outerwear).toBe('jacket-1')
  })

  it('cho phép chọn nhiều phụ kiện cùng lúc và bỏ chọn từng món', () => {
    const { selectGarment, clearSelection } = useFittingRoomStore.getState()
    selectGarment('accessories', 'watch-1')
    selectGarment('accessories', 'bag-1')
    selectGarment('accessories', 'glasses-1')
    expect(useFittingRoomStore.getState().outfit.accessories).toEqual(['watch-1', 'bag-1', 'glasses-1'])

    // Bấm lại bag-1 sẽ bỏ chọn bag-1 nhưng giữ watch-1 và glasses-1
    selectGarment('accessories', 'bag-1')
    expect(useFittingRoomStore.getState().outfit.accessories).toEqual(['watch-1', 'glasses-1'])

    // clearSelection xóa toàn bộ phụ kiện
    clearSelection('accessories')
    expect(useFittingRoomStore.getState().outfit.accessories).toEqual([])
  })

  it('không cho chọn quá 9 món nhưng vẫn cho thay món cùng nhóm', () => {
    useFittingRoomStore.setState({
      outfit: {
        tops: 'shirt-1',
        outerwear: 'jacket-1',
        bottoms: 'pants-1',
        onepiece: null,
        shoes: 'shoes-1',
        accessories: ['a-1', 'a-2', 'a-3', 'a-4', 'a-5'],
      },
    })
    const { selectGarment } = useFittingRoomStore.getState()
    selectGarment('accessories', 'a-6')
    expect(useFittingRoomStore.getState().outfit.accessories).toHaveLength(5)

    selectGarment('tops', 'shirt-2')
    expect(useFittingRoomStore.getState().outfit.tops).toBe('shirt-2')
  })

  it('xóa món đồ cũng bỏ chọn món đó', () => {
    const store = useFittingRoomStore.getState()
    store.addGarment(shirt)
    store.selectGarment('tops', shirt.id)
    useFittingRoomStore.getState().removeGarment(shirt.id)
    expect(useFittingRoomStore.getState().garments).toHaveLength(0)
    expect(useFittingRoomStore.getState().outfit.tops).toBeNull()
  })

  it('reset xác nhận quyền riêng tư khi đổi hoặc xoá ảnh người dùng', () => {
    const store = useFittingRoomStore.getState()
    store.setPrivacyConsent(true)
    store.setPersonImage({
      id: 'current',
      imageUrl: '/person.jpg',
      width: 683,
      height: 1024,
      warnings: [],
      createdAt: '2026-01-01T00:00:00.000Z',
    })
    expect(useFittingRoomStore.getState().privacyConsent).toBe(false)
    useFittingRoomStore.getState().setPrivacyConsent(true)
    useFittingRoomStore.getState().clearUserData()
    expect(useFittingRoomStore.getState().privacyConsent).toBe(false)
    expect(useFittingRoomStore.getState().personImage).toBeNull()
  })

  it('loadOutfitGarments nạp chính xác các món đồ vào nhóm tương ứng', () => {
    useFittingRoomStore.setState({
      garments: [
        { id: 'top-1', name: 'Áo', category: 'tops', frontOriginalUrl: '', frontProcessedUrl: '', backOriginalUrl: null, backProcessedUrl: null, createdAt: '' },
        { id: 'bot-1', name: 'Quần', category: 'bottoms', frontOriginalUrl: '', frontProcessedUrl: '', backOriginalUrl: null, backProcessedUrl: null, createdAt: '' },
        { id: 'acc-1', name: 'Mũ', category: 'accessories', frontOriginalUrl: '', frontProcessedUrl: '', backOriginalUrl: null, backProcessedUrl: null, createdAt: '' },
        { id: 'acc-2', name: 'Túi', category: 'accessories', frontOriginalUrl: '', frontProcessedUrl: '', backOriginalUrl: null, backProcessedUrl: null, createdAt: '' },
      ],
      outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
    })

    useFittingRoomStore.getState().loadOutfitGarments(['top-1', 'bot-1', 'acc-1', 'acc-2'])
    const state = useFittingRoomStore.getState().outfit
    expect(state.tops).toBe('top-1')
    expect(state.bottoms).toBe('bot-1')
    expect(state.accessories).toEqual(['acc-1', 'acc-2'])
  })
})

const kocItem = (position: number, category: KocFeedItem['category'], withProduct = true): KocFeedItem => ({
  position,
  imageIndex: 0,
  label: `Món ${position}`,
  category,
  matchLevel: 'exact',
  reportedByMe: false,
  product: withProduct
    ? { id: `p-${position}`, title: `Sản phẩm ${position}`, priceVnd: 199000, imageUrl: `https://cf.shopee.vn/file/${position}`, buyUrl: `/go/p-${position}`, wishlisted: false }
    : null,
})

const kocPost = (items: KocFeedItem[]): KocFeedPost => ({
  id: 'post-1',
  owner: { id: 'koc-1', name: 'Linh KOC', username: 'linh', avatar: '' },
  title: 'Đi làm thanh lịch',
  coverUrl: '/cover.webp',
  imageCount: 1,
  itemCount: items.length,
  hasCommission: true,
  styleTags: [],
  occasionTags: [],
  publishedAt: '2026-01-01T00:00:00.000Z',
  saved: false,
  caption: '',
  imageUrls: ['/cover.webp'],
  affiliateDisclosed: true,
  items,
  isOwner: false,
})

describe('khay "Từ bài KOC"', () => {
  beforeEach(() => {
    useFittingRoomStore.setState({
      garments: [],
      outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
      kocTray: null,
      kocSelected: [],
      inspirationCredit: true,
      selectionLimit: 8,
    })
  })

  it('mở khay từ bài, bỏ món không còn bán và chọn sẵn món theo thứ tự', () => {
    useFittingRoomStore.getState().setInspirationCredit(false)
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'tops'), kocItem(1, 'bottoms'), kocItem(2, 'shoes', false)]))
    const state = useFittingRoomStore.getState()
    expect(state.kocTray?.postId).toBe('post-1')
    expect(state.kocTray?.kocName).toBe('Linh KOC')
    expect(state.kocTray?.items.map((item) => item.position)).toEqual([0, 1])
    expect(state.kocTray?.unavailableCount).toBe(1)
    expect(state.kocSelected).toEqual([0, 1])
    expect(state.inspirationCredit).toBe(true)
  })

  it('món KOC tính vào giới hạn số món của gói', () => {
    useFittingRoomStore.setState({ selectionLimit: 2, outfit: { tops: 'shirt-1', outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] } })
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'accessories'), kocItem(1, 'shoes'), kocItem(2, null)]))
    expect(useFittingRoomStore.getState().kocSelected).toEqual([0])
    expect(useFittingRoomStore.getState().toggleKocItem(1)).toBe(false)
    expect(useFittingRoomStore.getState().kocSelected).toEqual([0])
    expect(useFittingRoomStore.getState().toggleKocItem(0)).toBe(true)
    expect(useFittingRoomStore.getState().toggleKocItem(2)).toBe(true)
    expect(useFittingRoomStore.getState().kocSelected).toEqual([2])
    expect(selectedItemCount(useFittingRoomStore.getState())).toBe(2)
  })

  it('chọn món KOC cùng nhóm thì thay món trong tủ, và ngược lại', () => {
    useFittingRoomStore.setState({ outfit: { tops: 'shirt-1', outerwear: null, bottoms: 'pants-1', onepiece: null, shoes: null, accessories: ['bag-1'] } })
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'onepiece'), kocItem(1, 'accessories')]))
    let state = useFittingRoomStore.getState()
    expect(state.outfit).toMatchObject({ tops: null, bottoms: null, accessories: ['bag-1'] })
    expect(state.kocSelected).toEqual([0, 1])

    state.selectGarment('tops', 'shirt-2')
    state = useFittingRoomStore.getState()
    expect(state.outfit.tops).toBe('shirt-2')
    expect(state.kocSelected).toEqual([1])
  })

  it('hai món KOC cùng ô thì chỉ giữ một', () => {
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'tops'), kocItem(1, 'tops'), kocItem(2, null), kocItem(3, null)]))
    expect(useFittingRoomStore.getState().kocSelected).toEqual([0, 2, 3])
    useFittingRoomStore.getState().toggleKocItem(1)
    expect(useFittingRoomStore.getState().kocSelected).toEqual([1, 2, 3])
  })

  it('mở lại bộ đồ cũ chọn đúng các món đã dùng', () => {
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'tops'), kocItem(1, 'bottoms'), kocItem(2, 'shoes')]), [2, 0, 9])
    expect(useFittingRoomStore.getState().kocSelected).toEqual([0, 2])
  })

  it('nạp đồ trong tủ giữ khay nhưng bỏ món KOC đụng nhóm', () => {
    useFittingRoomStore.setState({
      garments: [{ ...shirt, id: 'top-1' }],
    })
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'tops'), kocItem(1, 'shoes')]))
    useFittingRoomStore.getState().loadOutfitGarments(['top-1'])
    const state = useFittingRoomStore.getState()
    expect(state.outfit.tops).toBe('top-1')
    expect(state.kocTray).not.toBeNull()
    expect(state.kocSelected).toEqual([1])
  })

  it('đóng khay và làm mới phòng thử đều bỏ món KOC', () => {
    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'tops')]))
    useFittingRoomStore.getState().setInspirationCredit(false)
    useFittingRoomStore.getState().clearKocTray()
    expect(useFittingRoomStore.getState()).toMatchObject({ kocTray: null, kocSelected: [], inspirationCredit: true })

    useFittingRoomStore.getState().startRemix(kocPost([kocItem(0, 'tops')]))
    useFittingRoomStore.getState().resetWorkspace()
    expect(useFittingRoomStore.getState()).toMatchObject({ kocTray: null, kocSelected: [] })
  })

  it('giới hạn theo gói không vượt quá 9 món', () => {
    useFittingRoomStore.getState().setSelectionLimit(20)
    expect(useFittingRoomStore.getState().selectionLimit).toBe(9)
    useFittingRoomStore.getState().setSelectionLimit(2)
    expect(useFittingRoomStore.getState().selectionLimit).toBe(2)
  })

  it('đồ trong tủ và món KOC dùng chung một giới hạn theo gói', () => {
    useFittingRoomStore.setState({ kocTray: null, kocSelected: [] })
    useFittingRoomStore.getState().setSelectionLimit(2)
    const { selectGarment } = useFittingRoomStore.getState()
    selectGarment('tops', 'shirt-1')
    selectGarment('accessories', 'hat-1')
    selectGarment('accessories', 'bag-1')
    selectGarment('shoes', 'shoe-1')
    expect(useFittingRoomStore.getState().outfit).toMatchObject({ tops: 'shirt-1', shoes: null, accessories: ['hat-1'] })
    // Thay món cùng ô vẫn được dù đã đủ giới hạn.
    selectGarment('tops', 'shirt-2')
    expect(useFittingRoomStore.getState().outfit.tops).toBe('shirt-2')
    useFittingRoomStore.getState().setSelectionLimit(8)
  })
})
