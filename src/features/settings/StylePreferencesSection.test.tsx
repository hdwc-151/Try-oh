import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { StylePreferencesSection } from './StylePreferencesSection'

const api = vi.hoisted(() => ({
  fetchStyleProfile: vi.fn(),
  saveStyleProfile: vi.fn(),
  DEFAULT_STYLE_PROFILE: { favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 },
}))
vi.mock('../../services/style-profile-api', () => api)
const consentApi = vi.hoisted(() => ({
  fetchWardrobeAnalysisConsent: vi.fn(),
  saveWardrobeAnalysisConsent: vi.fn(),
}))
vi.mock('../../services/wardrobe-analysis-consent-api', () => consentApi)

describe('StylePreferencesSection', () => {
  beforeEach(() => {
    api.fetchStyleProfile.mockResolvedValue({ favoriteStyles: [], favoriteColors: [], bannedStyles: [], bannedColors: [], comfortPriority: 3 })
    api.saveStyleProfile.mockImplementation(async (profile) => profile)
    consentApi.fetchWardrobeAnalysisConsent.mockResolvedValue(null)
    consentApi.saveWardrobeAnalysisConsent.mockImplementation(async (consent: boolean) => consent)
  })
  afterEach(() => { vi.clearAllMocks() })

  it('chọn màu không bao giờ mặc rồi Lưu gửi đúng hồ sơ', async () => {
    render(<StylePreferencesSection />)
    const banned = await screen.findByRole('group', { name: 'Màu không bao giờ mặc' })
    fireEvent.click(within(banned).getByRole('button', { name: 'Đỏ' }))
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gu phối đồ' }))
    await waitFor(() => expect(api.saveStyleProfile).toHaveBeenCalledWith(expect.objectContaining({ bannedColors: ['red'] })))
  })

  it('chọn màu yêu thích đã bị cấm thì bỏ khỏi danh sách cấm', async () => {
    render(<StylePreferencesSection />)
    const banned = await screen.findByRole('group', { name: 'Màu không bao giờ mặc' })
    fireEvent.click(within(banned).getByRole('button', { name: 'Đỏ' }))
    fireEvent.click(within(screen.getByRole('group', { name: 'Màu yêu thích' })).getByRole('button', { name: 'Đỏ' }))
    expect(within(banned).getByRole('button', { name: 'Đỏ' })).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Lưu gu phối đồ' }))
    await waitFor(() => expect(api.saveStyleProfile).toHaveBeenCalledWith(expect.objectContaining({ favoriteColors: ['red'], bannedColors: [] })))
  })

  it('công tắc phân tích tủ đồ: null hiện tắt, bật thì lưu consent true', async () => {
    render(<StylePreferencesSection />)
    const toggle = await screen.findByRole('switch', { name: 'Phân tích tủ đồ bằng AI' })
    await waitFor(() => expect(toggle).toBeEnabled())
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(toggle)
    await waitFor(() => expect(consentApi.saveWardrobeAnalysisConsent).toHaveBeenCalledWith(true))
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
  })

  it('công tắc tải được true thì hiện bật; lưu lỗi thì trả về trạng thái cũ', async () => {
    consentApi.fetchWardrobeAnalysisConsent.mockResolvedValue(true)
    consentApi.saveWardrobeAnalysisConsent.mockRejectedValue(new Error('offline'))
    render(<StylePreferencesSection />)
    const toggle = await screen.findByRole('switch', { name: 'Phân tích tủ đồ bằng AI' })
    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'true'))
    fireEvent.click(toggle)
    expect(await screen.findByText('offline')).toBeInTheDocument()
    expect(toggle).toHaveAttribute('aria-checked', 'true')
  })

  it('tải consent lỗi thì công tắc bị khoá và hiện lỗi', async () => {
    consentApi.fetchWardrobeAnalysisConsent.mockRejectedValue(new Error('offline'))
    render(<StylePreferencesSection />)
    expect(await screen.findByText('Không tải được lựa chọn phân tích tủ đồ.')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Phân tích tủ đồ bằng AI' })).toBeDisabled()
  })

  it('hồ sơ gu lỗi nhưng consent tải được thì công tắc vẫn dùng được', async () => {
    api.fetchStyleProfile.mockRejectedValue(new Error('offline'))
    consentApi.fetchWardrobeAnalysisConsent.mockResolvedValue(true)
    render(<StylePreferencesSection />)
    const toggle = await screen.findByRole('switch', { name: 'Phân tích tủ đồ bằng AI' })
    await waitFor(() => expect(toggle).toBeEnabled())
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(toggle)
    await waitFor(() => expect(consentApi.saveWardrobeAnalysisConsent).toHaveBeenCalledWith(false))
  })

  it('tải hồ sơ lỗi thì không cho lưu để khỏi ghi đè gu thật', async () => {
    api.fetchStyleProfile.mockRejectedValue(new Error('offline'))
    render(<StylePreferencesSection />)
    expect(await screen.findByText('Không tải được gu phối đồ.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Lưu gu phối đồ' })).toBeNull()
  })
})
