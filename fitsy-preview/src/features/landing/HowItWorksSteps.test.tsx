import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HowItWorksSteps } from './HowItWorksSteps'
import { LandingPage } from './LandingPage'

describe('HowItWorksSteps Component', () => {
  it('renders all 4 step cards with their details', () => {
    const handleCollapse = vi.fn()
    render(<HowItWorksSteps onCollapse={handleCollapse} />)

    expect(screen.getByText('BƯỚC 01')).toBeInTheDocument()
    expect(screen.getByText('Số hoá tủ đồ')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 02')).toBeInTheDocument()
    expect(screen.getByText('Đồng bộ thời tiết & sự kiện')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 03')).toBeInTheDocument()
    expect(screen.getByText('Gợi ý phối đồ hài hoà')).toBeInTheDocument()
    expect(screen.getByText('BƯỚC 04')).toBeInTheDocument()
    expect(screen.getByText('Thử đồ ảo & Lookbook')).toBeInTheDocument()

    // Check tags and previews
    expect(screen.getByText('⚡ Tách nền 0.8s')).toBeInTheDocument()
    expect(screen.getByText('🌤️ Nhiệt độ thực tế')).toBeInTheDocument()
    expect(screen.getByText('🎨 Bảng màu Stylist')).toBeInTheDocument()
    expect(screen.getByText('📸 Poster Lookbook 2K')).toBeInTheDocument()
  })

  it('renders step count indicators 01 to 04', () => {
    render(<HowItWorksSteps />)
    expect(screen.getByText('01')).toBeInTheDocument()
    expect(screen.getByText('02')).toBeInTheDocument()
    expect(screen.getByText('03')).toBeInTheDocument()
    expect(screen.getByText('04')).toBeInTheDocument()
  })
})

describe('LandingPage (sàn diễn, quy trình & tính năng)', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn()
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    }
  })

  it('renders the process & features section with its heading and all 7 cards', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    expect(screen.getByRole('heading', { name: 'Từ tủ đồ đến bộ phối của bạn', level: 2 })).toBeInTheDocument()

    for (const title of [
      'Số hóa tủ đồ',
      'Phối theo thời tiết',
      'Phối màu',
      'Thử đồ bằng AI',
      'Tủ đồ tối giản',
      'Bình chọn',
      'Bộ sưu tập riêng',
    ]) {
      expect(screen.getByRole('heading', { name: title, level: 3 })).toBeInTheDocument()
    }
  })

  it('moves the feature carousel with ArrowRight and ArrowLeft', async () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const deck = screen.getByRole('region', { name: 'Thẻ tính năng' })
    expect(screen.getByRole('heading', { name: 'Thử đồ bằng AI', current: true })).toBeInTheDocument()

    fireEvent.keyDown(deck, { key: 'ArrowRight' })
    expect(await screen.findByRole('heading', { name: 'Tủ đồ tối giản', current: true })).toBeInTheDocument()

    fireEvent.keyDown(deck, { key: 'ArrowLeft' })
    expect(await screen.findByRole('heading', { name: 'Thử đồ bằng AI', current: true })).toBeInTheDocument()
  })

  it('switches looks on the runway using keyboard arrow keys ArrowRight and ArrowLeft', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const stage = () => screen.getByRole('group', { name: /^Sàn diễn · / })

    expect(stage()).toHaveAccessibleName(/1\/\d+$/)

    fireEvent.keyDown(stage(), { key: 'ArrowRight' })
    expect(stage()).toHaveAccessibleName(/2\/\d+$/)

    fireEvent.keyDown(stage(), { key: 'ArrowRight' })
    expect(stage()).toHaveAccessibleName(/3\/\d+$/)

    fireEvent.keyDown(stage(), { key: 'ArrowLeft' })
    expect(stage()).toHaveAccessibleName(/2\/\d+$/)
  })

  it('switches looks on the runway using next and prev buttons', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const stage = () => screen.getByRole('group', { name: /^Sàn diễn · / })

    expect(stage()).toHaveAccessibleName(/1\/\d+$/)

    fireEvent.click(screen.getByRole('button', { name: 'Bộ sau' }))
    expect(stage()).toHaveAccessibleName(/2\/\d+$/)

    fireEvent.click(screen.getByRole('button', { name: 'Bộ trước' }))
    expect(stage()).toHaveAccessibleName(/1\/\d+$/)
  })

  it('jumps to the features section when the navigation menu button is clicked', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)

    const target = document.getElementById('how-it-works')
    const scrollIntoView = vi.fn()
    Object.defineProperty(target, 'scrollIntoView', { value: scrollIntoView })

    const nav = screen.getByRole('navigation', { name: 'Điều hướng trang giới thiệu' })
    fireEvent.click(within(nav).getByRole('button', { name: 'Tính năng' }))
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })
  it('keeps the selected language when the landing page opens again', () => {
    const page = render(<LandingPage onOpenAuth={vi.fn()} />)
    try {
      fireEvent.change(screen.getByLabelText('Ngôn ngữ'), { target: { value: 'en' } })
      expect(screen.getByRole('heading', { name: 'Style the sample wardrobe' })).toBeInTheDocument()
      expect(document.documentElement.lang).toBe('en')
      fireEvent.change(screen.getByLabelText('Language'), { target: { value: 'zh-Hant' } })
      expect(screen.getByRole('heading', { name: '試搭範例衣櫃' })).toBeInTheDocument()
      page.unmount()
      render(<LandingPage onOpenAuth={vi.fn()} />)
      expect(screen.getByLabelText('語言')).toHaveValue('zh-Hant')
      expect(document.documentElement.lang).toBe('zh-Hant')
    } finally { window.localStorage.removeItem('fitsy:landing-language') }
  })
})
