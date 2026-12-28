import { describe, expect, it } from 'vitest'
import type { PublicUser } from '../auth/auth-store.js'
import type { BillingRepository } from './billing-repository.js'
import { BillingService } from './billing-service.js'
import type { CreatePaymentOrder, PaymentGateway, PaymentOrder } from './types.js'

const user: PublicUser = { id: 'user-1', email: 'u@example.com', displayName: 'User', createdAt: new Date().toISOString(), role: 'user', status: 'active' }

const setup = () => {
  const orders = new Map<string, PaymentOrder>()
  const repository: BillingRepository = {
    create: (input: CreatePaymentOrder) => {
      const now = new Date().toISOString()
      const order: PaymentOrder = { ...input, providerTransactionId: null, status: 'pending', checkoutUrl: null, createdAt: now, updatedAt: now, paidAt: null, accessExpiresAt: null }
      orders.set(order.id, order)
      return order
    },
    setCheckoutUrl: (id, checkoutUrl) => { const order = orders.get(id); if (!order) return null; order.checkoutUrl = checkoutUrl; return order },
    getOwned: (id, userId) => { const order = orders.get(id); return order?.userId === userId ? order : null },
    getByProviderOrder: () => null,
    listAll: () => [...orders.values()],
    complete: () => null,
    setStatus: () => undefined,
    close: () => undefined,
  }
  const calls: Array<{ returnUrl: string; cancelUrl: string }> = []
  const gateway: PaymentGateway = {
    provider: 'momo',
    createCheckout: async (_order, returnUrl, cancelUrl) => { calls.push({ returnUrl, cancelUrl }); return { checkoutUrl: 'https://pay.example.com/c' } },
    verifyWebhook: () => true,
  }
  return { service: new BillingService(repository, [gateway], 'https://fitsy.example.com'), calls }
}

describe('BillingService.createCheckout', () => {
  it('web: quay về /goi-dang-ky như cũ, không có app=1', async () => {
    const { service, calls } = setup()
    const { orderId } = await service.createCheckout(user, { planId: 'plus', provider: 'momo' })
    const url = new URL(calls[0]!.returnUrl)
    expect(url.origin + url.pathname).toBe('https://fitsy.example.com/goi-dang-ky')
    expect(url.searchParams.get('order')).toBe(orderId)
    expect(url.searchParams.has('app')).toBe(false)
  })

  it('app: vẫn quay về trang web của Fitsy, thêm app=1 cho cả quay lại và huỷ', async () => {
    const { service, calls } = setup()
    await service.createCheckout(user, { planId: 'plus', provider: 'momo', returnTo: 'app' })
    const back = new URL(calls[0]!.returnUrl)
    const cancel = new URL(calls[0]!.cancelUrl)
    expect(back.origin).toBe('https://fitsy.example.com')
    expect(back.searchParams.get('app')).toBe('1')
    expect(cancel.searchParams.get('app')).toBe('1')
    expect(cancel.searchParams.get('payment')).toBe('cancelled')
  })

  it('từ chối nơi quay lại tuỳ ý', async () => {
    const { service, calls } = setup()
    await expect(service.createCheckout(user, { planId: 'plus', provider: 'momo', returnTo: 'https://evil.example.com' })).rejects.toMatchObject({ statusCode: 400 })
    expect(calls).toHaveLength(0)
  })
})
