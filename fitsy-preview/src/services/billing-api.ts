import { apiFetch } from './api-client'
import type { BankTransferOrder, ExternalGateway, PaymentOrder, PaymentProvider } from '../types/billing'
import type { SubscriptionPlanId } from '../types/plans'

const readError = async (response: Response, fallback: string) => {
  const body = await response.json().catch(() => null) as { message?: string } | null
  return body?.message ?? fallback
}

export const billingApi = {
  async providers() {
    const response = await fetch('/api/billing/providers', { cache: 'no-store' })
    if (!response.ok) throw new Error(await readError(response, 'Không thể tải phương thức thanh toán.'))
    return response.json() as Promise<{ providers: Array<{ id: PaymentProvider; available: boolean }> }>
  },
  async createBankTransfer(planId: SubscriptionPlanId) {
    const response = await apiFetch('/api/billing/bank-transfers', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ planId }),
    })
    if (!response.ok) throw new Error(await readError(response, 'Không thể tạo đơn chuyển khoản.'))
    return response.json() as Promise<BankTransferOrder>
  },
  async pendingBankTransfers() {
    const response = await fetch('/api/billing/bank-transfers/pending', { cache: 'no-store' })
    if (!response.ok) throw new Error(await readError(response, 'Không thể tải đơn chuyển khoản.'))
    return response.json() as Promise<{ orders: BankTransferOrder[] }>
  },
  async confirmBankTransfer(reference: string, amountVnd: number, transactionId: string) {
    const response = await apiFetch('/api/billing/bank-transfers/' + encodeURIComponent(reference) + '/confirm', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ amountVnd, transactionId }),
    })
    if (!response.ok) throw new Error(await readError(response, 'Không thể xác nhận giao dịch.'))
    return response.json() as Promise<BankTransferOrder>
  },
  async createCheckout(planId: SubscriptionPlanId, provider: ExternalGateway) {
    const response = await apiFetch('/api/billing/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ planId, provider }),
    })
    if (!response.ok) throw new Error(await readError(response, 'Không thể bắt đầu thanh toán.'))
    return response.json() as Promise<{ orderId: string; checkoutUrl: string }>
  },
  async getOrder(id: string) {
    const response = await fetch('/api/billing/orders/' + encodeURIComponent(id), { cache: 'no-store' })
    if (!response.ok) throw new Error(await readError(response, 'Không thể kiểm tra giao dịch.'))
    return response.json() as Promise<PaymentOrder>
  },
}
