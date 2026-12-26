import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '../../services/auth-api'
import { AuthPage } from './AuthPage'

vi.mock('../../services/auth-api', () => ({
  isEmailConfirmationRequired: (error: { code?: string }) => error.code === 'email_confirmation_required',
  authApi: {
    providers: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    startSocialSignIn: vi.fn(),
    requestPasswordReset: vi.fn(),
    resetPassword: vi.fn(),
    resendSignupConfirmation: vi.fn(),
    verifyEmail: vi.fn(),
    verifyRecovery: vi.fn(),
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

  it('returns to the fitting room after Google sign-in', async () => {
    vi.mocked(authApi.providers).mockResolvedValue({ google: true })
    render(<AuthPage onAuthenticated={vi.fn()} />)
    fireEvent.click(await screen.findByRole('button', { name: /Google/ }))
    expect(authApi.startSocialSignIn).toHaveBeenCalledWith('google', '/phong-thu')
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

  it('asks for the emailed code after sign-up and signs in with it', async () => {
    const user = { id: 'u1' } as never
    const onAuthenticated = vi.fn()
    vi.mocked(authApi.register).mockRejectedValue(Object.assign(new Error('Check your inbox'), { code: 'email_confirmation_required' }))
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ status: 'signed-in', user })
    render(<AuthPage onAuthenticated={onAuthenticated} initialMode="register" />)
    fireEvent.change(screen.getByPlaceholderText('Tên của bạn'), { target: { value: 'Lan' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'lan@example.com' } })
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'Password-1' } })
    fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu'), { target: { value: 'Password-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))

    fireEvent.change(await screen.findByLabelText('Mã trong email'), { target: { value: '123 456' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận mã' }))
    await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(user, 'user'))
    expect(authApi.verifyEmail).toHaveBeenCalledWith({ type: 'signup', email: 'lan@example.com', code: '123456', password: 'Password-1' })
  })

  it('says what the password is missing instead of sending it', () => {
    vi.mocked(authApi.register).mockClear()
    render(<AuthPage onAuthenticated={vi.fn()} initialMode="register" />)
    fireEvent.change(screen.getByPlaceholderText('Tên của bạn'), { target: { value: 'Lan' } })
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'lan@example.com' } })
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'password1' } })
    fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu'), { target: { value: 'password1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Mật khẩu còn cần: chữ hoa, ký tự đặc biệt (như ! @ #).')
    expect(authApi.register).not.toHaveBeenCalled()
  })

  it('redeems the emailed reset link only when the new password is submitted, then names the account', async () => {
    const onAuthenticated = vi.fn()
    window.history.replaceState(null, '', '/reset-password#type=recovery&token_hash=reset-hash-1')
    vi.mocked(authApi.verifyRecovery).mockResolvedValue({ accessToken: 'a', refreshToken: 'r' })
    vi.mocked(authApi.resetPassword).mockResolvedValue({ id: 'u1', email: 'lan@example.com' } as never)
    render(<AuthPage onAuthenticated={onAuthenticated} />)
    expect(window.location.hash).toBe('')
    expect(authApi.verifyRecovery).not.toHaveBeenCalled()
    fireEvent.change(screen.getByLabelText('Mật khẩu mới'), { target: { value: 'Password-2' } })
    fireEvent.change(screen.getByPlaceholderText('Nhập lại mật khẩu'), { target: { value: 'Password-2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Lưu mật khẩu mới' }))
    await waitFor(() => expect(authApi.resetPassword).toHaveBeenCalledWith({ accessToken: 'a', refreshToken: 'r', password: 'Password-2' }))
    expect(await screen.findByText('lan@example.com')).toBeInTheDocument()
    expect(onAuthenticated).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Vào Fitsy' }))
    expect(onAuthenticated).toHaveBeenCalled()
  })
})
