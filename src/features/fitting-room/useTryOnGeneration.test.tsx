import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { tryOnApi } from '../../services/try-on-api'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { useTryOnGeneration } from './useTryOnGeneration'

vi.mock('../../services/try-on-api', () => ({
  tryOnApi: {
    listResults: vi.fn(),
    listOutfits: vi.fn(),
    getCredits: vi.fn(),
    generateAngle: vi.fn(),
    resumeGeneration: vi.fn(),
    deleteOutfit: vi.fn(),
  },
}))

describe('useTryOnGeneration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.localStorage.clear()
    useFittingRoomStore.setState({
      outfit: { tops: 'shirt-1', outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
      privacyConsent: true,
      preservePoseFront: true,
      preservePoseBack: true,
      kocTray: null,
      kocSelected: [],
      inspirationCredit: true,
      isLoadingGarments: false,
    })
    vi.mocked(tryOnApi.listResults).mockResolvedValue([])
    vi.mocked(tryOnApi.listOutfits).mockResolvedValue([])
    vi.mocked(tryOnApi.getCredits).mockResolvedValue({remaining:10,limit:10,unlimited:false})
    vi.mocked(tryOnApi.generateAngle).mockImplementation(async (angle) => ({
      angle,
      imageUrl: `/generated-${angle}.png`,
      createdAt: '2026-01-01T00:00:00.000Z',
      credits: {remaining:9,limit:10,unlimited:false},
    }))
  })

  it('only generates FRONT on the primary action and waits for an explicit BACK action', async () => {
    const { result } = renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

    await act(async () => result.current.generateAll())
    expect(tryOnApi.generateAngle).toHaveBeenCalledTimes(1)
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('front', ['shirt-1'], true, true, undefined, expect.any(Function))
    expect(result.current.states.back.status).toBe('idle')
    expect(result.current.creditStatus?.remaining).toBe(9)

    await act(async () => result.current.regenerate('back'))
    expect(tryOnApi.generateAngle).toHaveBeenCalledTimes(2)
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('back', ['shirt-1'], true, true, undefined, expect.any(Function))
  })

  it('gửi cờ preservePose độc lập cho ảnh trước và ảnh sau', async () => {
    useFittingRoomStore.setState({
      preservePoseFront: false,
      preservePoseBack: true,
    })
    const { result } = renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

    await act(async () => result.current.generateAll())
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('front', ['shirt-1'], false, true, undefined, expect.any(Function))

    await act(async () => result.current.regenerate('back'))
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('back', ['shirt-1'], true, true, undefined, expect.any(Function))
  })

  it('gửi kèm món từ bài KOC (sắp theo vị trí) và cờ ghi nguồn cảm hứng', async () => {
    const product = (position: number) => ({ id: `p-${position}`, title: `Sản phẩm ${position}`, priceVnd: null, imageUrl: `https://cf.shopee.vn/file/${position}`, buyUrl: `/go/p-${position}`, wishlisted: false })
    const item = (position: number) => ({ position, imageIndex: 0, label: `Món ${position}`, category: null, matchLevel: 'exact' as const, reportedByMe: false, product: product(position) })
    useFittingRoomStore.setState({
      kocTray: { postId: 'post-1', kocName: 'Linh KOC', items: [item(1), item(4)], unavailableCount: 0 },
      kocSelected: [4, 1],
      inspirationCredit: false,
    })
    const { result } = renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

    const remix = { kocItems: [{ postId: 'post-1', position: 1 }, { postId: 'post-1', position: 4 }], creditInspiration: false }
    await act(async () => result.current.generateAll())
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('front', ['shirt-1'], true, true, remix, expect.any(Function))

    await act(async () => result.current.regenerate('back'))
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('back', ['shirt-1'], true, true, remix, expect.any(Function))
  })

  it('tạo được ảnh chỉ với món từ bài KOC khi chưa chọn đồ trong tủ', async () => {
    useFittingRoomStore.setState({
      outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
      kocTray: {
        postId: 'post-1',
        kocName: 'Linh KOC',
        items: [{ position: 0, imageIndex: 0, label: 'Áo len', category: 'tops', matchLevel: 'similar', reportedByMe: false, product: { id: 'p-0', title: 'Áo len', priceVnd: 1, imageUrl: 'https://cf.shopee.vn/file/0', buyUrl: '/go/p-0', wishlisted: false } }],
        unavailableCount: 0,
      },
      kocSelected: [0],
    })
    const { result } = renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

    await act(async () => result.current.generateAll())
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('front', [], true, true, {
      kocItems: [{ postId: 'post-1', position: 0 }],
      creditInspiration: true,
    }, expect.any(Function))
  })

  it('không gửi gì khi không có món nào', async () => {
    useFittingRoomStore.setState({ outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] } })
    const { result } = renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())
    await act(async () => result.current.generateAll())
    expect(tryOnApi.generateAngle).not.toHaveBeenCalled()
  })

  it('chỉ tải lịch sử khi tab cần dữ liệu tạo ảnh được mở', async () => {
    const { rerender } = renderHook(
      ({ enabled }) => useTryOnGeneration(enabled),
      { initialProps: { enabled: false } },
    )

    expect(tryOnApi.listResults).not.toHaveBeenCalled()
    expect(tryOnApi.listOutfits).not.toHaveBeenCalled()

    rerender({ enabled: true })
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())
    expect(tryOnApi.listResults).toHaveBeenCalledOnce()
  })

  it('chọn lại ảnh toàn thân cũ thì chọn lại đúng các món của bộ góc trước để tạo góc sau ngay', async () => {
    useFittingRoomStore.setState({
      outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
      garments: [
        { id: 'kimono-1', category: 'onepiece' },
        { id: 'sandal-1', category: 'shoes' },
      ] as never,
    })
    const { result } = renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

    vi.mocked(tryOnApi.listResults).mockResolvedValue([{ angle: 'front', imageUrl: '/old-front.png', createdAt: '2026-01-01T00:00:00.000Z' }])
    vi.mocked(tryOnApi.listOutfits).mockResolvedValue([
      { id: 'o-1', frontImageUrl: '/old-front.png', backImageUrl: null, garmentIds: ['kimono-1', 'sandal-1'], createdAt: '2026-01-01T00:00:00.000Z' },
    ] as never)
    await act(async () => result.current.reloadResults())

    expect(useFittingRoomStore.getState().outfit).toMatchObject({ onepiece: 'kimono-1', shoes: 'sandal-1' })
    await act(async () => result.current.regenerate('back'))
    expect(tryOnApi.generateAngle).toHaveBeenLastCalledWith('back', ['kimono-1', 'sandal-1'], true, true, undefined, expect.any(Function))
  })

  it('tải lại trang thì chọn lại các món của bộ góc trước sau khi tủ đồ tải xong, nếu chưa chọn món nào', async () => {
    useFittingRoomStore.setState({
      outfit: { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] },
      garments: [],
      isLoadingGarments: true,
    })
    vi.mocked(tryOnApi.listResults).mockResolvedValue([{ angle: 'front', imageUrl: '/old-front.png', createdAt: '2026-01-01T00:00:00.000Z' }])
    vi.mocked(tryOnApi.listOutfits).mockResolvedValue([
      { id: 'o-1', frontImageUrl: '/old-front.png', backImageUrl: null, garmentIds: ['kimono-1'], createdAt: '2026-01-01T00:00:00.000Z' },
    ] as never)
    renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

    act(() => useFittingRoomStore.setState({ garments: [{ id: 'kimono-1', category: 'onepiece' }] as never, isLoadingGarments: false }))
    await waitFor(() => expect(useFittingRoomStore.getState().outfit.onepiece).toBe('kimono-1'))
  })

  it('tải lại trang không ghi đè các món người dùng đã chọn', async () => {
    useFittingRoomStore.setState({ garments: [{ id: 'shirt-1', category: 'tops' }, { id: 'kimono-1', category: 'onepiece' }] as never })
    vi.mocked(tryOnApi.listResults).mockResolvedValue([{ angle: 'front', imageUrl: '/old-front.png', createdAt: '2026-01-01T00:00:00.000Z' }])
    vi.mocked(tryOnApi.listOutfits).mockResolvedValue([
      { id: 'o-1', frontImageUrl: '/old-front.png', backImageUrl: null, garmentIds: ['kimono-1'], createdAt: '2026-01-01T00:00:00.000Z' },
    ] as never)
    renderHook(() => useTryOnGeneration())
    await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(useFittingRoomStore.getState().outfit).toMatchObject({ tops: 'shirt-1', onepiece: null })
  })

  describe('lượt đang tạo khi tải lại trang', () => {
    const storageKey = 'fitsy:pending-generation:user-1:v1'
    const oldFront = { angle: 'front' as const, imageUrl: '/old-front.png', createdAt: '2026-01-01T00:00:00.000Z' }
    const generated = { angle: 'front' as const, imageUrl: '/new-front.png', createdAt: '2026-01-02T00:00:00.000Z', credits: { remaining: 8, limit: 10, unlimited: false } }

    it('lưu mã lượt và lúc bắt đầu trong khi tạo, xong thì xoá', async () => {
      let finish = () => {}
      vi.mocked(tryOnApi.generateAngle).mockImplementation((_angle, _ids, _pose, _consent, _remix, onKey) => {
        onKey?.('key-12345')
        return new Promise((resolve) => { finish = () => resolve(generated) })
      })
      const { result } = renderHook(() => useTryOnGeneration(true, 10, 'user-1'))
      await waitFor(() => expect(tryOnApi.listOutfits).toHaveBeenCalledOnce())

      let running = Promise.resolve()
      act(() => { running = result.current.generateAll() })
      const stored = JSON.parse(window.localStorage.getItem(storageKey) ?? 'null')
      expect(stored).toMatchObject({ key: 'key-12345', angle: 'front' })
      expect(result.current.states.front).toMatchObject({ status: 'loading', startedAt: stored.startedAt })

      await act(async () => { finish(); await running })
      expect(window.localStorage.getItem(storageKey)).toBeNull()
    })

    it('hiện tiếp vòng số từ lúc bắt đầu cũ, không để kết quả cũ đè lên, rồi nhận ảnh mới', async () => {
      const pending = { key: 'key-12345', angle: 'front', startedAt: Date.now() - 20_000 }
      window.localStorage.setItem(storageKey, JSON.stringify(pending))
      let finish = () => {}
      vi.mocked(tryOnApi.resumeGeneration).mockReturnValue(new Promise((resolve) => { finish = () => resolve(generated) }))
      vi.mocked(tryOnApi.listResults).mockResolvedValue([oldFront])

      const { result } = renderHook(() => useTryOnGeneration(true, 10, 'user-1'))
      expect(result.current.states.front).toMatchObject({ status: 'loading', startedAt: pending.startedAt })
      await waitFor(() => expect(result.current.isHistoryLoading).toBe(false))
      expect(result.current.states.front.status).toBe('loading')

      await act(async () => finish())
      expect(result.current.states.front).toMatchObject({ status: 'success', result: { imageUrl: '/new-front.png' } })
      expect(result.current.creditStatus?.remaining).toBe(8)
      expect(window.localStorage.getItem(storageKey)).toBeNull()
      expect(tryOnApi.generateAngle).not.toHaveBeenCalled()
    })

    it('bỏ qua lượt đã quá hạn', () => {
      window.localStorage.setItem(storageKey, JSON.stringify({ key: 'key-12345', angle: 'front', startedAt: Date.now() - 60 * 60_000 }))
      const { result } = renderHook(() => useTryOnGeneration(true, 10, 'user-1'))
      expect(result.current.states.front.status).toBe('idle')
      expect(tryOnApi.resumeGeneration).not.toHaveBeenCalled()
    })
  })
})
