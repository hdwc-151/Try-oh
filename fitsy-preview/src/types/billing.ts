import type { SubscriptionPlanId } from './plans'

export type ExternalGateway = 'payos' | 'momo'
export type PaymentProvider = ExternalGateway | 'bank_transfer'
export type PaymentStatus = 'pending' | 'paid' | 'failed' | 'cancelled'

export type PaymentOrder = {
  id: string
  planId: SubscriptionPlanId
  provider: PaymentProvider
  amountVnd: number
  status: PaymentStatus
  paidAt: string | null
  accessExpiresAt: string | null
  providerOrderId?: string
  bankTransfer?: BankTransferDetails | null
}

export type BankTransferDetails = { bankName: string; accountNumber: string; accountName: string }

export type BankTransferOrder = {
  id: string
  planId: SubscriptionPlanId
  amountVnd: number
  reference: string
  bankTransfer: BankTransferDetails | null
  status: PaymentStatus
  createdAt: string
}

