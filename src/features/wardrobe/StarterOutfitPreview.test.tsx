import { fireEvent, render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { StarterOutfitPreview } from './StarterOutfitPreview'
import { STARTER_CLOSET_ITEMS } from './starterClosetData'
import { evaluateOutfit } from '../../plugins/outfit-rule-engine/engine'

it('recalculates the sample outfit when an optional layer is added and removed', () => {
  render(<StarterOutfitPreview />)
  fireEvent.click(screen.getByText('Thử phối đồ mẫu'))
  const initial = screen.getByText(/Điểm phối tham khảo/).parentElement!
  const before = initial.textContent
  const coat = STARTER_CLOSET_ITEMS.find(item => item.category === 'outerwear')!
  fireEvent.change(screen.getByLabelText('Áo khoác'), { target: { value: coat.id } })
  const outfit = ['top', 'bottom'].map(category => STARTER_CLOSET_ITEMS.find(item => item.category === category)!)
  expect(initial).toHaveTextContent(evaluateOutfit([...outfit, coat]).formattedScore)
  fireEvent.change(screen.getByLabelText('Áo khoác'), { target: { value: '' } })
  expect(initial.textContent).toBe(before)
})
