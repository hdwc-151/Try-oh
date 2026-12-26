import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resetFeatureFlags, setFeatureFlags } from './lib/features'
import { authApi } from './services/auth-api'
import App from './App'

vi.mock('./services/auth-api', () => ({
  authApi: {
    me: vi.fn(),
    providers: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    startSocialSignIn: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    resendSignupConfirmation: vi.fn(),
    logout: vi.fn(),
  },
}))

describe('App Navigation and LandingPage / AuthPage Integration', () => {
  beforeEach(() => {
    vi.mocked(authApi.me).mockResolvedValue(null)
    vi.mocked(authApi.providers).mockResolvedValue({ google: false })
    window.history.replaceState(null, '', '/')
    setFeatureFlags({ landing: true })
  })
  afterEach(resetFeatureFlags)

  it('renders LandingPage by default when user is not authenticated', async () => {
    render(<App />)

    // Should show landing page elements
    expect(await screen.findByRole('heading', { level: 1, name: /phòng thử đồ ảo/i }, { timeout: 10_000 })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Đăng nhập' }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByRole('button', { name: 'Vào phòng thử' }).length).toBeGreaterThanOrEqual(1)
  })

  it('switches to AuthPage with login mode when "Đăng nhập" is clicked and returns when "← Quay lại trang giới thiệu" is clicked', async () => {
    render(<App />)

    await screen.findByRole('heading', { level: 1, name: /phòng thử đồ ảo/i })
    const loginButtons = screen.getAllByRole('button', { name: 'Đăng nhập' })
    fireEvent.click(loginButtons[0])

    // Should show AuthPage in login mode
    const loginTab = await screen.findByRole('tab', { name: 'Đăng nhập' })
    expect(loginTab).toHaveAttribute('aria-selected', 'true')
    expect(window.location.pathname).toBe('/login')

    // Click "← Quay lại trang giới thiệu" to go back to LandingPage
    const backBtn = screen.getByRole('button', { name: '← Quay lại trang giới thiệu' })
    fireEvent.click(backBtn)

    expect(await screen.findByRole('heading', { level: 1, name: /phòng thử đồ ảo/i })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('switches to AuthPage with register mode when "Vào phòng thử" is clicked', async () => {
    render(<App />)

    await screen.findByRole('heading', { level: 1, name: /phòng thử đồ ảo/i })
    const registerCta = screen.getAllByRole('button', { name: 'Vào phòng thử' })[0]
    fireEvent.click(registerCta)

    // Should show AuthPage in register mode
    const registerTab = await screen.findByRole('tab', { name: 'Đăng ký' })
    expect(registerTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByPlaceholderText('Tên của bạn')).toBeInTheDocument()
    expect(window.location.pathname).toBe('/register')
  })

  it('direct visit to /login goes straight to AuthPage in login mode', async () => {
    window.history.replaceState(null, '', '/login')
    render(<App />)

    const loginTab = await screen.findByRole('tab', { name: 'Đăng nhập' })
    expect(loginTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: '← Quay lại trang giới thiệu' })).toBeInTheDocument()
  })

  it('direct visit to /register goes straight to AuthPage in register mode', async () => {
    window.history.replaceState(null, '', '/register')
    render(<App />)

    const registerTab = await screen.findByRole('tab', { name: 'Đăng ký' })
    expect(registerTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByPlaceholderText('Tên của bạn')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '← Quay lại trang giới thiệu' })).toBeInTheDocument()
  })

  it('direct visit to /reset-password goes straight to AuthPage in reset mode', async () => {
    window.history.replaceState(null, '', '/reset-password')
    render(<App />)

    expect(await screen.findByText('Bảo mật tài khoản')).toBeInTheDocument()
    expect(screen.getByText('Đặt mật khẩu mới')).toBeInTheDocument()
  })

  it('recovery URL with hash goes straight to AuthPage', async () => {
    window.history.replaceState(null, '', '/#type=recovery&access_token=foo&refresh_token=bar')
    render(<App />)

    expect(await screen.findByText('Bảo mật tài khoản')).toBeInTheDocument()
    expect(screen.getByText('Đặt mật khẩu mới')).toBeInTheDocument()
  })

  it('opens the reset form from an email link even when already signed in', async () => {
    vi.mocked(authApi.me).mockResolvedValue({ id: 'u1', email: 'a@example.com', displayName: 'An' } as never)
    window.history.replaceState(null, '', '/reset-password#type=recovery&token_hash=reset-hash-1')
    render(<App />)
    expect(await screen.findByText('Đặt mật khẩu mới')).toBeInTheDocument()
  })

  it('explains an expired verification link instead of opening the landing page', async () => {
    window.history.replaceState(null, '', '/#error=access_denied&error_code=otp_expired')
    render(<App />)
    expect(await screen.findByText(/Liên kết trong email không hợp lệ hoặc đã hết hạn/)).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it.each(['/login', '/'])('opens the fitting room after signing in from %s', async (path) => {
    vi.mocked(authApi.login).mockResolvedValue({ id: 'u1', email: 'a@example.com', displayName: 'An', role: 'user', status: 'active', createdAt: '2026-01-01' })
    // '/' kèm lỗi của link email cũng mở form đăng nhập.
    window.history.replaceState(null, '', path === '/' ? '/#error=access_denied&error_code=otp_expired' : path)
    render(<App />)
    fireEvent.change(await screen.findByPlaceholderText('ban@example.com'), { target: { value: 'a@example.com' } })
    fireEvent.change(document.querySelector('input[type=password]')!, { target: { value: 'mat-khau-1' } })
    fireEvent.submit(document.querySelector('form')!)
    await waitFor(() => expect(window.location.pathname).toBe('/phong-thu'))
  })

  it('opens the fitting room at / when signed in, and the landing page from the home button', async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: 'usr_test_123',
      email: 'nam@test.com',
      displayName: 'nam hh',
      role: 'user',
      status: 'active',
      createdAt: '2026-01-01',
    })
    window.history.replaceState(null, '', '/')

    render(<App />)

    // Inside the app, Header should display "Trang chủ"
    const homeButtons = await screen.findAllByRole('button', { name: /trang chủ/i })
    expect(homeButtons.length).toBeGreaterThanOrEqual(1)
    expect(window.location.pathname).toBe('/phong-thu')

    // Click "Trang chủ" to go back to LandingPage
    fireEvent.click(homeButtons[0])
    expect(window.location.pathname).toBe('/')
    expect(await screen.findByRole('heading', { level: 1, name: /phòng thử đồ ảo/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Đăng nhập' })).not.toBeInTheDocument()

    fireEvent.click(screen.getAllByRole('button', { name: 'Vào phòng thử' })[0])
    expect(window.location.pathname).toBe('/phong-thu')
  })

  it('sends guests to the sign-in form when the landing page is switched off', async () => {
    setFeatureFlags({ landing: false })
    render(<App />)
    expect(await screen.findByRole('tab', { name: 'Đăng nhập' })).toHaveAttribute('aria-selected', 'true')
    expect(screen.queryByRole('button', { name: '← Quay lại trang giới thiệu' })).not.toBeInTheDocument()
  })

  it('opens the feed from the home button when the landing page is switched off', async () => {
    setFeatureFlags({ landing: false })
    vi.mocked(authApi.me).mockResolvedValue({ id: 'u1', email: 'a@example.com', displayName: 'An', role: 'user', status: 'active', createdAt: '2026-01-01' })
    // Tải lại từ một landing mở trước khi admin tắt.
    window.history.replaceState({ fitsyLanding: true }, '', '/')
    render(<App />)
    const home = (await screen.findAllByRole('button', { name: /trang chủ/i }))[0]
    expect(window.location.pathname).toBe('/phong-thu')
    fireEvent.click(home)
    expect(window.location.pathname).toBe('/bang-tin')
  })
})
