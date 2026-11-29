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

it('giữ đúng áo, đổi quần và báo khi mọi món đang chọn đều bị khóa', () => {
  render(<StarterOutfitPreview />)
  fireEvent.click(screen.getByText('Thử phối đồ mẫu'))
  const top = screen.getByRole('combobox', { name: 'Áo' }) as HTMLSelectElement
  const bottom = screen.getByLabelText('Quần hoặc váy', { selector: 'select' }) as HTMLSelectElement
  const before = [top.value, bottom.value]
  fireEvent.click(screen.getByLabelText('Giữ món · Áo'))
  fireEvent.click(screen.getByText('Gợi ý bộ khác'))
  expect(top.value).toBe(before[0])
  expect(bottom.value).not.toBe(before[1])
  expect(screen.getByLabelText('Áo khoác', { selector: 'select' })).toHaveValue('')
  fireEvent.click(screen.getByLabelText('Giữ món · Quần hoặc váy'))
  fireEvent.click(screen.getByText('Gợi ý bộ khác'))
  expect(screen.getByRole('status')).toHaveTextContent('Chưa có cách phối khác')
  fireEvent.click(screen.getByLabelText('Giữ món · Áo'))
  expect(top).toBeEnabled()
})

it('đổi nhu cầu mặc cập nhật giải thích và giữ nguyên món đã khóa', () => {
  render(<StarterOutfitPreview />)
  fireEvent.click(screen.getByText('Thử phối đồ mẫu'))
  fireEvent.click(screen.getByLabelText('Giữ món · Áo'))
  const top = screen.getByRole('combobox', { name: 'Áo' }) as HTMLSelectElement
  const original = top.value
  fireEvent.change(screen.getByLabelText('Nhu cầu mặc'), { target: { value: 'professional/office' } })
  expect(screen.getByText(/Đi làm:/)).toBeInTheDocument()
  expect(top).toBeDisabled()
  expect(top.value).toBe(original)
})

it('giải thích điểm từng tiêu chí và cập nhật độ trang trọng theo dịp', () => {
  render(<StarterOutfitPreview />)
  fireEvent.click(screen.getByText('Thử phối đồ mẫu'))
  fireEvent.click(screen.getByText('Xem điểm theo tiêu chí'))
  const row = screen.getByText('Độ trang trọng và họa tiết').parentElement!
  const before = row.textContent
  expect(screen.getAllByRole('definition')).toHaveLength(5)
  expect(screen.getByText(/Chưa chọn thời tiết/)).toBeVisible()
  fireEvent.change(screen.getByLabelText('Nhu cầu mặc'), { target: { value: 'social/reception' } })
  expect(row.textContent).not.toBe(before)
  const items = ['top', 'bottom'].map(category => STARTER_CLOSET_ITEMS.find(item => item.category === category)!)
  const score = evaluateOutfit(items, { occasion: 'social/reception' }).axes.formality
  expect(row).toHaveTextContent(score.toFixed(2).replace('.', ',') + ' / 20')
})
