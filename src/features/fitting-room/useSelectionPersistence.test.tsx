import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { storageKeys } from '../../services/local-storage-keys'
import { useFittingRoomStore } from '../../store/useFittingRoomStore'
import { useSelectionPersistence } from './useSelectionPersistence'

vi.mock('../../services/try-on-api', () => ({ tryOnApi: { getKocPost: vi.fn().mockRejectedValue(new Error('hidden')) } }))

const empty = { tops: null, outerwear: null, bottoms: null, onepiece: null, shoes: null, accessories: [] }
const garments = [{ id: 'shirt-1', category: 'tops' }, { id: 'jeans-1', category: 'bottoms' }] as never

describe('useSelectionPersistence', () => {
  beforeEach(() => {
    window.localStorage.clear()
    useFittingRoomStore.setState({ outfit: empty, garments: [], isLoadingGarments: true, kocTray: null, kocSelected: [] })
  })

  it('ghi lại món đang chọn và chọn lại sau khi tải lại trang, bỏ món đã xoá khỏi tủ', () => {
    const first = renderHook(() => useSelectionPersistence('user-1'))
    act(() => useFittingRoomStore.setState({ garments, isLoadingGarments: false }))
    act(() => useFittingRoomStore.getState().selectGarment('tops', 'shirt-1'))
    act(() => useFittingRoomStore.getState().selectGarment('bottoms', 'jeans-1'))
    first.unmount()

    // Tải lại trang: store về trống, tủ đồ tải lại (quần đã bị xoá).
    useFittingRoomStore.setState({ outfit: empty, garments: [], isLoadingGarments: true })
    renderHook(() => useSelectionPersistence('user-1'))
    act(() => useFittingRoomStore.setState({ garments: [{ id: 'shirt-1', category: 'tops' }] as never, isLoadingGarments: false }))
    expect(useFittingRoomStore.getState().outfit).toMatchObject({ tops: 'shirt-1', bottoms: null })
  })

  it('lưu riêng theo tài khoản', () => {
    window.localStorage.setItem(storageKeys.fittingSelection('user-2'), JSON.stringify({ garmentIds: ['shirt-1'], koc: null }))
    renderHook(() => useSelectionPersistence('user-1'))
    act(() => useFittingRoomStore.setState({ garments, isLoadingGarments: false }))
    expect(useFittingRoomStore.getState().outfit.tops).toBeNull()
  })
})
