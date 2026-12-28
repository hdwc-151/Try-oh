import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '../../services/auth-api'
import { readAuthLinkNotice, readEmailLink } from './auth-link'
import { VerifyEmailPage } from './VerifyEmailPage'

vi.mock('../../services/auth-api', () => ({ authApi: { verifyEmail: vi.fn(), logout: vi.fn() } }))

const open = (url: string) => window.history.replaceState(null, '', url)

describe('email links', () => {
  beforeEach(() => vi.mocked(authApi.verifyEmail).mockReset())

  it('asks for a password and names the account before opening the app', async () => {
    open('/verify-email#type=signup&token_hash=signup-hash')
    const onVerified = vi.fn()
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ status: 'signed-in', user: { id: 'u1', email: 'lan@example.com' } } as never)
    render(<VerifyEmailPage currentEmail="an@example.com" onVerified={onVerified} onBack={vi.fn()} />)
    expect(screen.getByText(/đang đăng nhập an@example.com/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Hãy nhập mật khẩu.')
    fireEvent.change(screen.getByLabelText('Mật khẩu bạn muốn dùng'), { target: { value: 'password1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Mật khẩu còn cần')
    expect(authApi.verifyEmail).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText('Mật khẩu bạn muốn dùng'), { target: { value: 'Password-1' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xác minh email' }))
    expect(await screen.findByText('lan@example.com')).toBeInTheDocument()
    expect(authApi.verifyEmail).toHaveBeenCalledWith({ type: 'signup', tokenHash: 'signup-hash', password: 'Password-1' })
    expect(window.location.hash).toBe('')
    expect(onVerified).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Vào Fitsy' }))
    expect(onVerified).toHaveBeenCalled()
  })

  it('sends people back to sign in after an email change', async () => {
    open('/verify-email#type=email_change&token_hash=change-hash')
    const onVerified = vi.fn()
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ status: 'email-changed' })
    render(<VerifyEmailPage onVerified={onVerified} onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi email' }))
    expect(await screen.findByText(/Hãy đăng nhập bằng địa chỉ mới/)).toBeInTheDocument()
    expect(onVerified).not.toHaveBeenCalled()
  })

  it('goes straight back to the app when the same account is signed in here', async () => {
    open('/verify-email#type=email_change&token_hash=change-hash')
    const onVerified = vi.fn()
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ status: 'email-changed', user: { id: 'u1' } } as never)
    render(<VerifyEmailPage onVerified={onVerified} onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi email' }))
    await waitFor(() => expect(onVerified).toHaveBeenCalled())
  })

  it('tells the user when the other inbox still has to confirm', async () => {
    open('/verify-email#type=email_change&token_hash=change-hash')
    vi.mocked(authApi.verifyEmail).mockResolvedValue({ status: 'pending' })
    render(<VerifyEmailPage onVerified={vi.fn()} onBack={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi email' }))
    expect(await screen.findByText(/hộp thư còn lại/)).toBeInTheDocument()
  })

  it('opens only the Fitsy app from redirect_to', () => {
    open('/verify-email#type=signup&token_hash=abc&redirect_to=' + encodeURIComponent('fitsy://auth-callback'))
    expect(readEmailLink()?.appLink).toBe('fitsy://auth-callback?type=signup&token_hash=abc')
    open('/verify-email#type=signup&token_hash=abc&redirect_to=' + encodeURIComponent('evil://auth-callback'))
    expect(readEmailLink()?.appLink).toBeNull()
  })

  it('pins the app link to the Fitsy package on Android', () => {
    const agent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (Linux; Android 16; Pixel 9)')
    open('/reset-password#type=recovery&token_hash=abc&redirect_to=' + encodeURIComponent('fitsy://reset-password'))
    expect(readEmailLink()?.appLink).toBe('intent://reset-password?type=recovery&token_hash=abc#Intent;scheme=fitsy;package=vn.fitsy.app;end')
    agent.mockRestore()
  })

  it('explains links that Supabase already handled', () => {
    open('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid')
    expect(readAuthLinkNotice()?.tone).toBe('error')
    open('/#access_token=a&refresh_token=b&type=signup')
    expect(readAuthLinkNotice()?.text).toMatch(/đã được xác minh/)
    open('/#type=recovery&access_token=a&refresh_token=b')
    expect(readAuthLinkNotice()).toBeNull()
    open('/')
    expect(readAuthLinkNotice()).toBeNull()
  })
})
