import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { PlanSnapshot } from '../../types/plans'
import { PlansPage } from './PlansPage'
import { billingApi } from '../../services/billing-api'

const snapshot: PlanSnapshot = {
  current: { planId: 'free', planName: 'Free', unlimited: false, entitlements: { imageCredits: 10, wardrobeItems: 20, savedOutfits: 10, selectedGarments: 8, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false } },
  plans: [
    { id: 'free', name: 'Free', description: 'Dùng thử.', monthlyPriceVnd: 0, recommended: false, entitlements: { imageCredits: 10, wardrobeItems: 20, savedOutfits: 10, selectedGarments: 8, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false }, highlights: ['10 ảnh tạo thử trọn đời'] },
    { id: 'pro', name: 'Pro', description: 'Sáng tạo.', monthlyPriceVnd: 199000, recommended: true, entitlements: { imageCredits: 200, wardrobeItems: 300, savedOutfits: 150, selectedGarments: 8, livePreviewSessions: 0, livePreviewSeconds: 10, livePreviewFastMode: false }, highlights: ['200 ảnh mỗi chu kỳ'] },
  ],
}

describe('PlansPage', () => {
  it('shows configured methods after plan selection and updates only when the server confirms payment', async () => {
    const providers = vi.spyOn(billingApi, 'providers').mockResolvedValue({ providers: [
      { id: 'payos', available: true }, { id: 'momo', available: false }, { id: 'bank_transfer', available: true },
    ] })
    const created = vi.spyOn(billingApi, 'createBankTransfer').mockResolvedValue({
      id: 'payment-1', planId: 'pro', amountVnd: 199000, reference: 'FT1234567812345678',
      bankTransfer: { accountNumber: '00000001', bankName: 'Ngân hàng thử', accountName: 'Fitsy thử' },
      createdAt: '2026-12-03', status: 'pending',
    })
    const refreshed = vi.spyOn(billingApi, 'getOrder').mockResolvedValue({
      id: 'payment-1', planId: 'pro', amountVnd: 199000, provider: 'bank_transfer', status: 'paid', paidAt: 'now', accessExpiresAt: null,
    })
    const reload = vi.fn()
    try {
      render(<PlansPage snapshot={snapshot} loading={false} error={null} onNavigate={vi.fn()} onReload={reload} />)
      expect(screen.queryByRole('button', { name: 'VietQR' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Chọn gói Pro' }))
      expect(await screen.findByRole('button', { name: 'VietQR' })).toBeEnabled()
      expect(screen.queryByRole('button', { name: 'MoMo' })).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', { name: 'Chuyển khoản ngân hàng' }))
      expect(await screen.findByText('FT1234567812345678')).toBeInTheDocument()
      expect(created).toHaveBeenCalledWith('pro')
      expect(reload).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra trạng thái' }))
      await waitFor(() => expect(reload).toHaveBeenCalledTimes(1))
      expect(screen.getByText('Đã xác nhận thanh toán')).toBeInTheDocument()
    } finally {
      window.history.replaceState(null, '', '/')
      providers.mockRestore()
      created.mockRestore()
      refreshed.mockRestore()
    }
  })
})
