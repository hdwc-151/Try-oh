import { describe, expect, it } from 'vitest'
import { calculateCampaign, emptyCampaign } from './campaign-economics'

const draft = {
  price: '400000', productCost: '200000', fulfillment: '20000', feeRate: '10', returnRate: '10',
  returnLoss: '40000', fixedCost: '6100000', orders: '50',
}

describe('Partner campaign economics', () => {
  it('accounts for order fees, return losses, and fixed spend without double-counting', () => {
    expect(calculateCampaign(draft)).toEqual({ perOrder: 122000, breakEven: 50n, period: 0, lossAtCurrentVolume: false })
    expect(calculateCampaign({ ...draft, feeRate: '15' })).toEqual({ perOrder: 104000, breakEven: 59n, period: -900000, lossAtCurrentVolume: true })
  })

  it('keeps break-even undefined for losses and rejects incomplete or impossible assumptions', () => {
    expect(calculateCampaign({ ...draft, returnRate: '100' })?.breakEven).toBeNull()
    expect(calculateCampaign({ ...draft, feeRate: '100.01' })).toBeNull()
    expect(calculateCampaign({ ...draft, orders: '-1' })).toBeNull()
    expect(calculateCampaign(emptyCampaign)).toBeNull()
  })
})
