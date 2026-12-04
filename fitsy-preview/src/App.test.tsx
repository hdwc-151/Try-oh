import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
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
  })

  it('renders LandingPage by default when user is not authenticated', async () => {
    render(<App />)

    // Should show landing page elements
    expect(await screen.findByRole('heading', { level: 1, name: /Phòng thử đồ ảo/i })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Đăng nhập' }).length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByRole('button', { name: 'Trải nghiệm ngay' }).length).toBeGreaterThanOrEqual(1)
  })

  it('switches to AuthPage with login mode when "Đăng nhập" is clicked and returns when "← Quay lại trang giới thiệu" is clicked', async () => {
    render(<App />)

    await screen.findByRole('heading', { level: 1, name: /Phòng thử đồ ảo/i })
    const loginButtons = screen.getAllByRole('button', { name: 'Đăng nhập' })
    fireEvent.click(loginButtons[0])

    // Should show AuthPage in login mode
    const loginTab = await screen.findByRole('tab', { name: 'Đăng nhập' })
    expect(loginTab).toHaveAttribute('aria-selected', 'true')
    expect(window.location.pathname).toBe('/login')

    // Click "← Quay lại trang giới thiệu" to go back to LandingPage
    const backBtn = screen.getByRole('button', { name: '← Quay lại trang giới thiệu' })
    fireEvent.click(backBtn)

    expect(await screen.findByRole('heading', { level: 1, name: /Phòng thử đồ ảo/i })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('switches to AuthPage with register mode when "Trải nghiệm ngay" is clicked', async () => {
    render(<App />)

    await screen.findByRole('heading', { level: 1, name: /Phòng thử đồ ảo/i })
    const registerCta = screen.getAllByRole('button', { name: 'Trải nghiệm ngay' })[0]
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

  it('allows authenticated user to view LandingPage at / and go back and forth to the app', async () => {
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

    // Should show landing page with personalized Welcome and "Vào phòng thử đồ"
    expect(await screen.findByRole('heading', { level: 1, name: /Phòng thử đồ ảo/i })).toBeInTheDocument()
    expect(screen.getByText('nam hh')).toBeInTheDocument()
    const goToAppBtn = screen.getAllByRole('button', { name: /vào phòng thử đồ/i })[0]
    expect(goToAppBtn).toBeInTheDocument()

    // Click to enter app
    fireEvent.click(goToAppBtn)
    expect(window.location.pathname).toBe('/phong-thu')

    // Inside the app, Header should display "Trang chủ"
    const homeButtons = await screen.findAllByRole('button', { name: /trang chủ/i })
    expect(homeButtons.length).toBeGreaterThanOrEqual(1)

    // Click "Trang chủ" to go back to LandingPage
    fireEvent.click(homeButtons[0])
    expect(window.location.pathname).toBe('/')
    expect(await screen.findByRole('heading', { level: 1, name: /Phòng thử đồ ảo/i })).toBeInTheDocument()
  })
})
