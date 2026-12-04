import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DeleteAccountPanel, SupportPanel } from './AccountActions'

describe('Account settings', () => {
  it('only deletes after the second explicit action and exact confirmation text', async () => {
    const onDelete = vi.fn(async () => {})
    const { container } = render(<DeleteAccountPanel onDelete={onDelete} />)
    const panel = container.querySelector('details')!
    expect(panel.open).toBe(false)
    expect(onDelete).not.toHaveBeenCalled()
    panel.open = true
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận' }))
    const input = screen.getByRole('textbox', { name: 'Nhập XÓA để xác nhận' })
    const confirm = screen.getByRole('button', { name: 'Xóa vĩnh viễn' })
    fireEvent.change(input, { target: { value: 'XOA' } })
    expect(confirm).toBeDisabled()
    fireEvent.change(input, { target: { value: 'XÓA' } })
    expect(onDelete).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }))
    fireEvent.click(screen.getByRole('button', { name: 'Tiếp tục xác nhận' }))
    expect(screen.getByRole('button', { name: 'Xóa vĩnh viễn' })).toBeDisabled()
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'XÓA' } })
    fireEvent.click(screen.getByRole('button', { name: 'Xóa vĩnh viễn' }))
    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1))
  })

  it('leaves the support channels blank and surfaces advice for the selected topic', () => {
    const { container } = render(<SupportPanel />)
    container.querySelector('details')!.open = true
    const contacts = container.querySelectorAll('dd')
    expect(contacts).toHaveLength(2)
    for (const field of contacts) expect(field).toBeEmptyDOMElement()
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'payments' } })
    expect(within(container).getByText(/ghi mã đơn/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sao chép yêu cầu' })).toBeDisabled()
  })
})
