import { fireEvent, render, screen, within } from '@testing-library/react'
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

it('so sánh cùng bối cảnh và cho chọn lại bộ trước khi đổi gợi ý', () => {
  render(<StarterOutfitPreview />)
  fireEvent.click(screen.getByText('Thử phối đồ mẫu'))
  const bottom = screen.getByLabelText('Quần hoặc váy', { selector: 'select' }) as HTMLSelectElement
  const original = bottom.value
  fireEvent.click(screen.getByLabelText('Giữ món · Áo'))
  fireEvent.click(screen.getByRole('button', { name: 'Gợi ý bộ khác' }))
  const comparison = within(screen.getByRole('region', { name: 'So sánh hai bộ phối' }))
  expect(bottom.value).not.toBe(original)
  expect(comparison.getByText(/^Bộ A/)).toBeVisible()
  expect(comparison.getByText(/^Bộ B/)).toBeVisible()
  expect(within(comparison.getByLabelText('Chênh lệch điểm của bộ B so với A')).getAllByRole('definition')).toHaveLength(5)
  expect(comparison.getByText('Độ mới so với bộ trước')).toBeVisible()
  fireEvent.click(comparison.getByRole('button', { name: 'Dùng lại bộ A' }))
  expect(bottom.value).toBe(original)
  expect(screen.queryByRole('region', { name: 'So sánh hai bộ phối' })).not.toBeInTheDocument()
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

it('chấm theo nhiệt độ nhập, xử lý 0 °C và trả về mặc định khi xóa hoặc vượt giới hạn', () => {
  render(<StarterOutfitPreview />)
  fireEvent.click(screen.getByText('Thử phối đồ mẫu'))
  fireEvent.click(screen.getByText('Xem điểm theo tiêu chí'))
  const control = screen.getByLabelText('Nhiệt độ nơi bạn mặc (°C)')
  const weather = screen.getByText('Thời tiết', { selector: 'dt' }).parentElement!
  expect(weather).toHaveTextContent('13,50 / 15')
  fireEvent.change(control, { target: { value: '0' } })
  expect(screen.getByText(/bạn nhập: 0 °C/)).toBeVisible()
  expect(weather).not.toHaveTextContent('13,50 / 15')
  fireEvent.change(control, { target: { value: '35' } })
  expect(screen.getByText(/bạn nhập: 35 °C/)).toBeVisible()
  fireEvent.change(control, { target: { value: '61' } })
  expect(control).toHaveAttribute('aria-invalid', 'true')
  expect(weather).toHaveTextContent('13,50 / 15')
  fireEvent.change(control, { target: { value: '' } })
  expect(screen.getByText(/Chưa chọn thời tiết/)).toBeVisible()
  expect(control).toHaveAttribute('aria-invalid', 'false')
})
