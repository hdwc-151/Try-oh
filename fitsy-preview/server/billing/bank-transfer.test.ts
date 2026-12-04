// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createTestDatabase } from '../__tests__/pglite-pool.js'
import type { PublicUser } from '../auth/auth-store.js'
import { BillingService } from './billing-service.js'
import { PostgresBillingRepository } from './postgres-billing-repository.js'

const user = (suffix: string, role: PublicUser['role'] = 'user'): PublicUser => ({
  id: '00000000-0000-4000-8000-0000000000' + suffix,
  email: suffix + '@example.com', displayName: 'Test ' + suffix, createdAt: '2026-12-03', role, status: 'active',
})

describe('Direct bank transfer', () => {
  it('reuses pending orders, enforces role, amount, and ownership, and grants only once', async () => {
    const fixture = await createTestDatabase()
    const buyer = user('21')
    const second = user('22')
    const admin = user('99', 'admin')
    const repo = new PostgresBillingRepository(fixture.pool)
    const billing = new BillingService(repo, [], 'https://example.com', undefined, {
      accountNumber: '0000000001', accountName: 'Example account', bankName: 'Example bank',
    })
    try {
      await fixture.createUser(buyer.id, buyer.email)
      await fixture.createUser(second.id, second.email)
      const before = await fixture.db.query<{ credit_balance: number }>('select credit_balance from profiles where id=$1', [buyer.id])
      const order = await billing.createBankTransfer(buyer, 'pro')
      expect(await billing.createBankTransfer(buyer, 'pro')).toEqual(order)
      const another = await billing.createBankTransfer(second, 'pro')
      expect(order.reference).toMatch(/^FT[A-F0-9]{16}$/)
      expect(another.reference).not.toBe(order.reference)
      expect(await billing.getOrder(buyer, order.id)).toMatchObject({ status: 'pending' })
      expect((await fixture.db.query<{ credit_balance: number }>('select credit_balance from profiles where id=$1', [buyer.id])).rows).toEqual(before.rows)
      await expect(billing.getOrder(second, order.id)).rejects.toMatchObject({ statusCode: 404 })
      await expect(billing.pendingBankTransfers(buyer)).rejects.toMatchObject({ statusCode: 403 })
      expect(await billing.pendingBankTransfers(admin)).toHaveLength(2)
      const amount = order.amountVnd
      const transactionId = 'BANK-TXN-001'
      await expect(billing.confirmBankTransfer(buyer, order.reference, { amountVnd: amount, transactionId }))
        .rejects.toMatchObject({ statusCode: 403 })
      await expect(billing.confirmBankTransfer(admin, order.reference, { amountVnd: amount + 1, transactionId }))
        .rejects.toMatchObject({ statusCode: 400 })
      expect(await billing.confirmBankTransfer(admin, order.reference, { amountVnd: amount, transactionId }))
        .toMatchObject({ status: 'paid' })
      await billing.confirmBankTransfer(admin, order.reference, { amountVnd: amount, transactionId })
      await expect(billing.confirmBankTransfer(admin, another.reference, { amountVnd: another.amountVnd, transactionId }))
        .rejects.toMatchObject({ statusCode: 409 })
      expect(await billing.getOrder(second, another.id)).toMatchObject({ status: 'pending' })
      const granted = await fixture.db.query('select 1 from credit_ledger where event_type=\'subscription_granted\'')
      expect(granted.rows).toHaveLength(1)
    } finally { await fixture.close() }
  })
})
