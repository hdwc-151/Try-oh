import type { SubscriptionPlanId } from '../plans/types.js'

export type GatewayProvider = 'payos' | 'momo'
export type PaymentProvider = GatewayProvider | 'bank_transfer'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled'

export type BankTransferDetails = { bankName: string; accountNumber: string; accountName: string }

export type PaymentOrder = {
  id: string
  userId: string | null
  customerEmail: string
  customerName: string
  planId: SubscriptionPlanId
  provider: PaymentProvider
  providerOrderId: string
  providerTransactionId: string | null
  amountVnd: number
  status: PaymentStatus
  checkoutUrl: string | null
  createdAt: string
  updatedAt: string
  paidAt: string | null
  accessExpiresAt: string | null
  bankTransfer?: BankTransferDetails | null
}

export type CreatePaymentOrder = Omit<PaymentOrder,
  'providerTransactionId' | 'status' | 'checkoutUrl' | 'createdAt' | 'updatedAt' | 'paidAt' | 'accessExpiresAt'
> & { userId: string }

export type GatewayCheckout = { checkoutUrl: string }

export interface PaymentGateway {
  readonly provider: GatewayProvider
  createCheckout(order: PaymentOrder, returnUrl: string, cancelUrl: string): Promise<GatewayCheckout>
  verifyWebhook(payload: Record<string, unknown>): boolean
}
