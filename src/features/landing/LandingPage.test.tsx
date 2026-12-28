import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setAppLanguage, setAppLanguageLive } from '../../i18n'
import type { AuthUser } from '../../types/auth'
import { landingCopy } from './landing-copy'
import { BANDS, BAND_IMAGES, FITTING, HERO_LOOKS, RAIL_PIECES, TRY_ON_LOOKS } from './landing-data'
import { LandingPage } from './LandingPage'
import { clearPendingLook, readPendingLook } from './pending-look'
import { RUNWAY_LOOKS } from './runway-looks'

vi.mock('../../i18n', async (importOriginal) => ({ ...await importOriginal<typeof import('../../i18n')>(), setAppLanguage: vi.fn() }))

const user = { id: 'u1', email: 'a@example.com', displayName: 'An' } as AuthUser
const enterButton = () => screen.getAllByRole('button', { name: 'Vào phòng thử' })[0]

// jsdom không có WebGL nên các test này chạy bản dùng ảnh, cũng là bản dự phòng cho máy yếu.
describe('LandingPage', () => {
  beforeEach(() => clearPendingLook())
  afterEach(() => vi.restoreAllMocks())

  it('shows every section without WebGL', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)
    expect(document.querySelector('.fitsy-landing')).toHaveAttribute('data-mode', 'flat')
    expect(screen.getByRole('heading', { level: 1, name: 'Try-oh, phòng thử đồ ảo' })).toBeInTheDocument()
    for (const name of ['Cả tủ đồ gói gọn trong một không gian', 'Hôm nay bao nhiêu độ?', 'Từ món rời rạc thành bộ hoàn chỉnh', 'Phân vân? Hỏi bạn bè', 'Thử bộ đầu tiên của bạn']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeInTheDocument()
    }
  })

  it('shows one outfit at a time together with the names of its pieces', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)
    expect(screen.getByRole('list', { name: 'Yếm jeans và áo kẻ' })).toHaveTextContent('Yếm jeans xanh')

    fireEvent.click(screen.getByRole('button', { name: 'Bộ tiếp theo' }))
    expect(screen.getByRole('list', { name: 'Cardigan kem và quần nâu' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Yếm jeans và áo kẻ' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Bộ 6: Linen mùa hè' }))
    fireEvent.click(screen.getByRole('button', { name: 'Bộ tiếp theo' }))
    expect(screen.getByRole('button', { name: 'Bộ 6: Linen mùa hè' })).toHaveAttribute('aria-current', 'true')
  })

  it('steps through the clothes rail', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)
    expect(screen.getByText('Blazer xanh lá')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Món tiếp theo' }))
    expect(screen.getByText('Áo len màu bí đỏ')).toBeInTheDocument()
  })

  it('changes the suggested pieces with the temperature', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)
    const slider = screen.getByRole('slider', { name: 'Nhiệt độ ngoài trời' })
    const mixer = within(document.getElementById('landing-mix')!)
    expect(mixer.getByText('Sơ mi xanh nhạt')).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '12' } })
    expect(mixer.getByText('Lạnh, cần áo khoác dày')).toBeInTheDocument()
    expect(mixer.getByText('Áo duffle xanh rêu')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Áo tiếp theo' }))
    expect(mixer.getByText('Măng tô camel')).toBeInTheDocument()

    fireEvent.change(slider, { target: { value: '34' } })
    expect(mixer.getByText('Dép đan chéo')).toBeInTheDocument()
  })

  it('marks the outfit picked in the friends poll', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)
    const tag = screen.getByRole('button', { name: /Polo len, quần âu be/ })
    fireEvent.click(tag)
    expect(tag).toHaveAttribute('aria-pressed', 'true')
  })

  it('remembers an outfit only after the visitor picks one', () => {
    const onOpenAuth = vi.fn()
    render(<LandingPage onOpenAuth={onOpenAuth} />)
    fireEvent.click(enterButton())
    expect(onOpenAuth).toHaveBeenCalledWith('register')
    expect(readPendingLook()).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Khoác hồng, váy tầng' }))
    fireEvent.click(enterButton())
    expect(readPendingLook()).toBe(3)
  })

  it('opens the fitting room directly for a signed-in user', () => {
    const onOpenAuth = vi.fn(), onGoToApp = vi.fn()
    render(<LandingPage onOpenAuth={onOpenAuth} currentUser={user} onGoToApp={onGoToApp} />)
    fireEvent.click(enterButton())
    expect(onGoToApp).toHaveBeenCalledWith('fitting')
    expect(onOpenAuth).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Đăng nhập' })).not.toBeInTheDocument()
  })

  it('scrolls to a section from the main navigation', () => {
    render(<LandingPage onOpenAuth={vi.fn()} />)
    const scrollIntoView = vi.fn()
    Object.defineProperty(document.getElementById('landing-mix'), 'scrollIntoView', { value: scrollIntoView })
    fireEvent.click(within(screen.getByRole('navigation', { name: 'Điều hướng chính' })).getByRole('link', { name: 'Phối đồ' }))
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })

  it('reloads the whole app in the selected language', () => {
    const page = render(<LandingPage onOpenAuth={vi.fn()} />)
    try {
      fireEvent.change(screen.getByLabelText('Ngôn ngữ'), { target: { value: 'en' } })
      expect(setAppLanguage).toHaveBeenCalledWith('en')
      page.unmount()
      setAppLanguageLive('en')
      render(<LandingPage onOpenAuth={vi.fn()} />)
      expect(screen.getByRole('heading', { name: 'Your whole wardrobe in one place' })).toBeInTheDocument()
      expect(screen.getByLabelText('Language')).toHaveValue('en')
    } finally { setAppLanguageLive('vi') }
  })
})

describe('landing copy', () => {
  // Tên món nằm riêng với ảnh, ghép với nhau theo thứ tự.
  it.each(Object.entries(landingCopy))('has a name for every piece in %s', (_language, copy) => {
    expect(copy.hero.looks.map(({ items }) => items.length)).toEqual(HERO_LOOKS.map(({ pins }) => pins.length))
    expect(copy.rail.pieces).toHaveLength(RAIL_PIECES.length)
    expect(copy.tryOn.looks).toHaveLength(TRY_ON_LOOKS.length)
    for (const band of BANDS) {
      expect(copy.weather.bands[band].items).toHaveLength(BAND_IMAGES[band].length)
      for (const index of FITTING[band].flat()) expect(copy.weather.bands[band].items[index]).toBeTruthy()
    }
  })

  it('links every try-on outfit to a saved look', () => {
    for (const { pendingLook } of TRY_ON_LOOKS) expect(RUNWAY_LOOKS[pendingLook]).toBeDefined()
  })
})
