import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '../../services/auth-api'
import { AuthPage } from './AuthPage'

vi.mock('../../services/auth-api', () => ({
  authApi: {
    providers: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    startSocialSignIn: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    resendSignupConfirmation: vi.fn(),
  },
}))

describe('AuthPage', () => {
  beforeEach(() => {
    vi.mocked(authApi.providers).mockResolvedValue({ google: false })
    window.history.replaceState(null, '', '/')
  })

  it('renders in login mode by default', () => {
    render(<AuthPage onAuthenticated={vi.fn()} />)
    const loginTab = screen.getByRole('tab', { name: 'Đăng nhập' })
    expect(loginTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByRole('button', { name: 'Đăng nhập' })).toBeInTheDocument()
  })

  it('renders in register mode when initialMode="register"', () => {
    render(<AuthPage onAuthenticated={vi.fn()} initialMode="register" />)
    const registerTab = screen.getByRole('tab', { name: 'Đăng ký' })
    expect(registerTab).toHaveAttribute('aria-selected', 'true')
    expect(screen.getByPlaceholderText('Tên của bạn')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tạo tài khoản' })).toBeInTheDocument()
  })

  it('renders "← Quay lại trang giới thiệu" and calls onBackToLanding when clicked', () => {
    const onBackToLanding = vi.fn()
    render(<AuthPage onAuthenticated={vi.fn()} onBackToLanding={onBackToLanding} />)

    const backButton = screen.getByRole('button', { name: '← Quay lại trang giới thiệu' })
    expect(backButton).toBeInTheDocument()

    fireEvent.click(backButton)
    expect(onBackToLanding).toHaveBeenCalledTimes(1)
  })

  it('renders in reset mode if direct visit to /reset-password', () => {
    window.history.replaceState(null, '', '/reset-password')
    render(<AuthPage onAuthenticated={vi.fn()} />)
    expect(screen.getByText('Bảo mật tài khoản')).toBeInTheDocument()
    expect(screen.getByText('Đặt mật khẩu mới')).toBeInTheDocument()
  })
})
