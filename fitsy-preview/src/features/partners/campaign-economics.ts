export const campaignFields = {
  price: { max: 1_000_000_000, step: 1 },
  productCost: { max: 1_000_000_000, step: 1 },
  fulfillment: { max: 1_000_000_000, step: 1 },
  feeRate: { max: 100, step: 0.01 },
  returnRate: { max: 100, step: 0.01 },
  returnLoss: { max: 1_000_000_000, step: 1 },
  fixedCost: { max: 1_000_000_000_000, step: 1 },
  orders: { max: 1_000_000, step: 1 },
} as const

export type CampaignField = keyof typeof campaignFields
export type CampaignInput = Record<CampaignField, string>
const fields = Object.keys(campaignFields) as CampaignField[]

export const emptyCampaign = Object.fromEntries(fields.map(field => [field, ''])) as CampaignInput

export function calculateCampaign(draft: CampaignInput) {
  const entries = fields.map(field => {
    const text = draft[field].trim()
    const number = Number(text)
    const { max, step } = campaignFields[field]
    const valid = /^\d+(?:\.\d{1,2})?$/.test(text) && number <= max
      && (step !== 1 || Number.isInteger(number))
    return [field, valid ? number : undefined] as const
  })
  if (entries.some(([, value]) => value === undefined)) return null

  const { price, productCost, fulfillment, feeRate, returnRate, returnLoss, fixedCost, orders } =
    Object.fromEntries(entries) as Record<CampaignField, number>

  // Tính bằng số nguyên BigInt trước khi chia, để hòa vốn không lệch khi phần trăm là số thập phân.
  const scale = 10_000n
  const fees = BigInt(Math.round(feeRate * 100))
  const returns = BigInt(Math.round(returnRate * 100))
  const kept = (BigInt(price) - BigInt(productCost) - BigInt(fulfillment)) * scale - BigInt(price) * fees
  const contribution = kept * (scale - returns) - BigInt(returnLoss) * returns * scale
  const denominator = scale * scale
  const totalFixed = BigInt(fixedCost) * denominator
  const breakEven = contribution > 0n ? (totalFixed + contribution - 1n) / contribution : null
  return {
    perOrder: Number(contribution) / Number(denominator),
    period: Number(contribution * BigInt(orders) - totalFixed) / Number(denominator),
    breakEven,
    lossAtCurrentVolume: contribution * BigInt(orders) < totalFixed,
  }
}
