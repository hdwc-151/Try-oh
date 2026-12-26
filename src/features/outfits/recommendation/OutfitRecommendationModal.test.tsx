import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Garment } from '../../../types/fitting-room'
import type { RecommendationResponse } from '../../../types/recommendation-api'
import { OutfitRecommendationModal } from './OutfitRecommendationModal'

const api = vi.hoisted(() => ({
  fetchRecommendations: vi.fn(),
  readCachedRecommendations: vi.fn(),
  swapRecommendation: vi.fn(),
  writeCachedRecommendations: vi.fn(),
}))
vi.mock('../../../services/recommendation-api', () => api)
vi.mock('../../../services/outfit-feedback-api', () => ({ sendOutfitFeedback: vi.fn(), fetchOutfitAffinity: vi.fn() }))
vi.mock('../../../services/style-profile-api', () => ({ migrateLegacyStylePreferences: vi.fn().mockResolvedValue(undefined) }))
const consentApi = vi.hoisted(() => ({ saveWardrobeAnalysisConsent: vi.fn() }))
vi.mock('../../../services/wardrobe-analysis-consent-api', () => consentApi)

const garment = (id: string, name: string, category: Garment['category']): Garment => ({
  id, name, category,
  frontOriginalUrl: `/mock/${id}.jpg`, frontProcessedUrl: `/mock/${id}.png`,
  backOriginalUrl: null, backProcessedUrl: null, createdAt: '2026-01-01',
})

const tee = garment('top-1', 'Áo thun trắng cotton', 'tops')
const trousers = garment('bottom-1', 'Quần tây xám chỉn chu', 'bottoms')
const sneakers = garment('shoe-1', 'Giày sneaker trắng', 'shoes')

const response = (overrides: Partial<RecommendationResponse> = {}): RecommendationResponse => ({
  outfits: [{
    id: 'top-1:bottom-1', score: 88, tier: 'excellent',
    parts: { weather: 90, proportion: 85, color: 90, preference: 87 },
    isOriginalSet: false, tags: ['Bình thường', 'Dễ chịu'], explanation: 'Bình thường, màu sắc hài hòa, hợp 24°C.',
    slots: { tops: tee, bottoms: trousers, shoes: sneakers, accessories: [] },
  }],
  gaps: [],
  missingShoes: false,
  ...overrides,
})

const renderModal = () => render(
  <OutfitRecommendationModal open={true} userId="u1" garments={[tee, trousers, sneakers]} onClose={vi.fn()} onApplyOutfit={vi.fn()} />,
)

const VIBE_LABELS = ['Bình thường', 'Năng động', 'Cá tính', 'Thư sinh', 'Lịch sự', 'Sang trọng', 'Truyền thống']

describe('OutfitRecommendationModal', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    api.fetchRecommendations.mockResolvedValue(response())
    api.readCachedRecommendations.mockReturnValue(null)
    api.swapRecommendation.mockResolvedValue(null)
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.clearAllMocks()
  })

  it('hiện đúng 7 chip tính chất, mỗi chip một lần', () => {
    renderModal()
    const toolbar = screen.getByRole('toolbar', { name: /Bộ lọc nhanh/i })
    const buttons = within(toolbar).getAllByRole('button')
    for (const label of VIBE_LABELS) expect(buttons.filter((button) => button.textContent?.includes(label))).toHaveLength(1)
    // 1 nút thời tiết + 7 chip tính chất
    expect(buttons).toHaveLength(8)
  })


  it('bấm "Lịch sự" gọi API với tính chất smart', async () => {
    renderModal()
    fireEvent.click(within(screen.getByRole('toolbar', { name: /Bộ lọc nhanh/i })).getByRole('button', { name: /Thư sinh/i }))
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    fireEvent.click(within(screen.getByRole('toolbar', { name: /Bộ lọc nhanh/i })).getByRole('button', { name: /Lịch sự/i }))
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(api.fetchRecommendations).toHaveBeenLastCalledWith(expect.objectContaining({ vibe: 'smart' }))
  })

  it('hiện nhãn mức điểm Xuất sắc cho bộ tốt nhất', async () => {
    renderModal()
    expect(await screen.findByText(/Xuất sắc/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đổi áo khác' })).toBeInTheDocument()
  })

  it('tủ chưa có giày hiện lời nhắc thêm giày', async () => {
    api.fetchRecommendations.mockResolvedValue(response({ missingShoes: true }))
    renderModal()
    expect(await screen.findByText(/Thêm giày để hoàn thiện/)).toBeInTheDocument()
  })

  it('mất mạng thì hiện bộ đã lưu và nút Thử lại', async () => {
    api.fetchRecommendations.mockRejectedValue(new Error('offline'))
    api.readCachedRecommendations.mockReturnValue(response())
    renderModal()
    expect(await screen.findByRole('button', { name: /Thử lại/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đổi áo khác' })).toBeInTheDocument()
    expect(api.readCachedRecommendations).toHaveBeenCalledWith('u1', expect.objectContaining({ vibe: expect.any(String) }))
  })

  it('analysisConsent null hiện thẻ xin phép; bấm Cho phép lưu true rồi tải lại gợi ý', async () => {
    api.fetchRecommendations.mockResolvedValue(response({ analysisConsent: null }))
    consentApi.saveWardrobeAnalysisConsent.mockResolvedValue(true)
    renderModal()
    expect(await screen.findByText('Cho phép Fitsy phân tích tủ đồ?')).toBeInTheDocument()
    const callsBefore = api.fetchRecommendations.mock.calls.length
    api.fetchRecommendations.mockResolvedValue(response({ analysisConsent: true }))
    fireEvent.click(screen.getByRole('button', { name: 'Cho phép' }))
    await waitFor(() => expect(consentApi.saveWardrobeAnalysisConsent).toHaveBeenCalledWith(true))
    await waitFor(() => expect(screen.queryByText('Cho phép Fitsy phân tích tủ đồ?')).toBeNull())
    await act(async () => { await vi.advanceTimersByTimeAsync(300) })
    expect(api.fetchRecommendations.mock.calls.length).toBeGreaterThan(callsBefore)
  })

  it('lưu lựa chọn lỗi thì giữ thẻ và hiện lỗi', async () => {
    api.fetchRecommendations.mockResolvedValue(response({ analysisConsent: null }))
    consentApi.saveWardrobeAnalysisConsent.mockRejectedValue(new Error('Không lưu được'))
    renderModal()
    fireEvent.click(await screen.findByRole('button', { name: 'Không, cảm ơn' }))
    expect(await screen.findByText('Không lưu được')).toBeInTheDocument()
    expect(screen.getByText('Cho phép Fitsy phân tích tủ đồ?')).toBeInTheDocument()
  })

  it.each([true, false])('analysisConsent %s thì không hiện thẻ xin phép', async (value) => {
    api.fetchRecommendations.mockResolvedValue(response({ analysisConsent: value }))
    renderModal()
    expect(await screen.findByText(/Xuất sắc/)).toBeInTheDocument()
    expect(screen.queryByText('Cho phép Fitsy phân tích tủ đồ?')).toBeNull()
  })

  it('bấm đổi áo gọi API đổi món với ô tops và id các món', async () => {
    renderModal()
    fireEvent.click(await screen.findByRole('button', { name: 'Đổi áo khác' }))
    await waitFor(() => expect(api.swapRecommendation).toHaveBeenCalledWith(expect.objectContaining({ slot: 'tops', garmentIds: ['top-1', 'bottom-1', 'shoe-1'] })))
  })
})
