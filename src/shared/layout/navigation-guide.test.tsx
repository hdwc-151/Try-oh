import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MobileNavigation } from './MobileNavigation'
import { SideNavigation } from './SideNavigation'

const renderBoth = (activeView: 'wardrobe' | 'fitting', selectedCount: number) => {
  const { container } = render(<>
    <SideNavigation activeView={activeView} historyCount={0} selectedCount={selectedCount} onViewChange={vi.fn()} subItems={{}} />
    <MobileNavigation activeView={activeView} selectedCount={selectedCount} onNavigate={vi.fn()} onQuickAction={vi.fn()} />
  </>)
  return container.querySelectorAll('[data-guide="try-go"]')
}

describe('Hướng dẫn chỉ vào Phòng thử trên thanh điều hướng', () => {
  it('chỉ khi đang ở Tủ đồ và đã chọn món, có trên cả thanh bên và thanh dưới', () => {
    expect(renderBoth('wardrobe', 0)).toHaveLength(0)
    expect(renderBoth('fitting', 1)).toHaveLength(0)
    const marks = renderBoth('wardrobe', 1)
    expect(marks).toHaveLength(2)
    expect(marks[0]).toHaveAccessibleName('Phòng thử')
    expect(marks[1]).toHaveAccessibleName('Phòng thử')
  })
})
