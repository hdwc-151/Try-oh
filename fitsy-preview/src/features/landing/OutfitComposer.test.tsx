import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  OutfitComposer,
  COMPOSER_TOPS,
  COMPOSER_BOTTOMS,
  COMPOSER_SHOES,
} from './OutfitComposer'
import { TryOnMuseumShowcase } from './TryOnMuseumShowcase'

describe('OutfitComposer Component', () => {
  beforeEach(() => {
    if (!window.matchMedia) {
      window.matchMedia = vi.fn().mockImplementation((query) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }))
    }
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('renders correctly with default outfit selection and categories', () => {
    render(<OutfitComposer />)

    // Check category groups
    expect(screen.getByRole('group', { name: 'Áo' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Quần và váy' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Giày' })).toBeInTheDocument()

    // Default outfit: Sơ mi caro + Quần short trắng + Sneaker
    expect(screen.getByText('Sơ mi caro + Quần short trắng + Sneaker')).toBeInTheDocument()

    // Screen reader live region
    expect(
      screen.getByText(/Bản phối hiện tại: Sơ mi caro, Quần short trắng, Sneaker/i)
    ).toBeInTheDocument()

    // Default button states
    const plaidShirtBtn = screen.getByRole('button', { name: 'Sơ mi caro' })
    const whiteShortsBtn = screen.getByRole('button', { name: 'Quần short trắng' })
    const sneakersBtn = screen.getByRole('button', { name: 'Sneaker' })

    expect(plaidShirtBtn).toHaveAttribute('aria-pressed', 'true')
    expect(whiteShortsBtn).toHaveAttribute('aria-pressed', 'true')
    expect(sneakersBtn).toHaveAttribute('aria-pressed', 'true')

    // An unselected item has aria-pressed="false"
    const croptopBtn = screen.getByRole('button', { name: 'Croptop đen' })
    expect(croptopBtn).toHaveAttribute('aria-pressed', 'false')

    // Initially, "Tạo bởi AI" badge is not visible
    expect(screen.queryByText('Tạo bởi AI')).not.toBeInTheDocument()
  })

  it('changes aria-pressed correctly when a garment is clicked', () => {
    render(<OutfitComposer />)

    const plaidShirtBtn = screen.getByRole('button', { name: 'Sơ mi caro' })
    const croptopBtn = screen.getByRole('button', { name: 'Croptop đen' })

    expect(plaidShirtBtn).toHaveAttribute('aria-pressed', 'true')
    expect(croptopBtn).toHaveAttribute('aria-pressed', 'false')

    // Click Croptop đen
    fireEvent.click(croptopBtn)

    expect(croptopBtn).toHaveAttribute('aria-pressed', 'true')
    expect(plaidShirtBtn).toHaveAttribute('aria-pressed', 'false')

    // Label should update
    expect(screen.getByText('Croptop đen + Quần short trắng + Sneaker')).toBeInTheDocument()

    // Stage alt should update
    expect(screen.getByAltText('Croptop đen')).toBeInTheDocument()

    // Screen reader live region should update
    expect(
      screen.getByText(/Bản phối hiện tại: Croptop đen, Quần short trắng, Sneaker/i)
    ).toBeInTheDocument()
  })

  it('changes outfit and shows "Tạo bởi AI" when "Phối ngẫu nhiên" is clicked with mocked Math.random', () => {
    // Current defaults:
    // Top: index 0 (plaid-shirt)
    // Bottom: index 1 (white-shorts)
    // Shoe: index 0 (sneakers)
    // When randomizing:
    // availableTops: 5 items (all except plaid-shirt). Index 0 is black-croptop.
    // availableBottoms: 2 items (black-skirt, wide-pants). Index 0 is black-skirt.
    // availableShoes: 2 items (chunky-sneakers, loafers). Index 0 is chunky-sneakers.
    vi.spyOn(Math, 'random').mockReturnValue(0)

    render(<OutfitComposer />)

    const randomBtn = screen.getByRole('button', { name: /Phối ngẫu nhiên/i })
    fireEvent.click(randomBtn)

    // With Math.random returning 0, should pick the first available option in each category
    expect(screen.getByText('Croptop đen + Chân váy đen + Sneaker đế dày')).toBeInTheDocument()

    // "Tạo bởi AI" badge should now be visible
    expect(screen.getByText('Tạo bởi AI')).toBeInTheDocument()

    // aria-pressed should reflect the new selection
    expect(screen.getByRole('button', { name: 'Croptop đen' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Chân váy đen' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Sneaker đế dày' })).toHaveAttribute('aria-pressed', 'true')

    // If user subsequently clicks an item manually, "Tạo bởi AI" badge should disappear
    const whiteTeeBtn = screen.getByRole('button', { name: 'Áo thun trắng' })
    fireEvent.click(whiteTeeBtn)
    expect(screen.queryByText('Tạo bởi AI')).not.toBeInTheDocument()
    expect(screen.getByText('Áo thun trắng + Chân váy đen + Sneaker đế dày')).toBeInTheDocument()
  })

  it('renders "Thử ngay" button and calls onTryNow callback when provided', () => {
    const handleTryNow = vi.fn()
    render(<OutfitComposer onTryNow={handleTryNow} />)

    const tryNowBtn = screen.getByRole('button', { name: /Thử ngay/i })
    expect(tryNowBtn).toBeInTheDocument()

    fireEvent.click(tryNowBtn)
    expect(handleTryNow).toHaveBeenCalledTimes(1)
  })

  it('hides "Thử ngay" button when onTryNow is not provided', () => {
    render(<OutfitComposer />)
    expect(screen.queryByRole('button', { name: /Thử ngay/i })).not.toBeInTheDocument()
  })

  it('renders all 12 showcase items across categories', () => {
    render(<OutfitComposer />)

    // All 6 tops
    for (const item of COMPOSER_TOPS) {
      expect(screen.getByRole('button', { name: item.name })).toBeInTheDocument()
    }

    // All 3 bottoms
    for (const item of COMPOSER_BOTTOMS) {
      expect(screen.getByRole('button', { name: item.name })).toBeInTheDocument()
    }

    // All 3 shoes
    for (const item of COMPOSER_SHOES) {
      expect(screen.getByRole('button', { name: item.name })).toBeInTheDocument()
    }
  })

  it('renders occasion preset chips and updates outfit when an occasion is clicked', () => {
    render(<OutfitComposer />)

    // Check occasion chips exist
    const workChip = screen.getByRole('button', { name: /Đi làm/i })
    const outingChip = screen.getByRole('button', { name: /Đi chơi/i })
    const streetChip = screen.getByRole('button', { name: /Dạo phố/i })
    const partyChip = screen.getByRole('button', { name: /Dự tiệc/i })

    expect(workChip).toBeInTheDocument()
    expect(outingChip).toBeInTheDocument()
    expect(streetChip).toBeInTheDocument()
    expect(partyChip).toBeInTheDocument()

    // Click "Đi làm" chip -> preset outfit for work: Cardigan + Quần ống rộng + Giày lười
    fireEvent.click(workChip)
    expect(screen.getByText('Cardigan + Quần ống rộng + Giày lười')).toBeInTheDocument()
    expect(screen.getByText('Tạo bởi AI')).toBeInTheDocument()
    expect(workChip).toHaveAttribute('aria-pressed', 'true')

    // Click "Đi chơi" chip -> Áo thun trắng + Quần short trắng + Sneaker
    fireEvent.click(outingChip)
    expect(screen.getByText('Áo thun trắng + Quần short trắng + Sneaker')).toBeInTheDocument()
    expect(outingChip).toHaveAttribute('aria-pressed', 'true')
    expect(workChip).toHaveAttribute('aria-pressed', 'false')
  })
})

describe('TryOnMuseumShowcase Integration with OutfitComposer', () => {
  it('renders three tabs: "Thử đồ", "Phối thử", "Video" and switches between them', () => {
    const handleTryNow = vi.fn()
    render(<TryOnMuseumShowcase onTryNow={handleTryNow} />)

    // Check all three tab buttons
    const thuDoTab = screen.getByRole('button', { name: /Thử đồ/i })
    const phoiThuTab = screen.getByRole('button', { name: /Phối thử/i })
    const videoTab = screen.getByRole('button', { name: /Video/i })

    expect(thuDoTab).toBeInTheDocument()
    expect(phoiThuTab).toBeInTheDocument()
    expect(videoTab).toBeInTheDocument()

    // Initially in "Thử đồ" mode
    expect(screen.getByText(/Mẫu thử 01 \/ 05/i)).toBeInTheDocument()

    // Switch to "Phối thử" tab
    fireEvent.click(phoiThuTab)

    // Should display the composer heading with <= 8 words
    const composerHeading = screen.getByText('Chọn từng món hoặc bấm Phối ngẫu nhiên')
    expect(composerHeading).toBeInTheDocument()
    expect(composerHeading.textContent?.trim().split(/\s+/).length).toBeLessThanOrEqual(8)

    // Outfit composer should be visible
    expect(screen.getByRole('group', { name: 'Áo' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Phối ngẫu nhiên/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Thử ngay/i })).toBeInTheDocument()

    // Arrow keys should NOT affect looks when in composer tab
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(screen.queryByText(/Mẫu thử 02 \/ 05/i)).not.toBeInTheDocument()

    // Switch to "Video" tab
    fireEvent.click(videoTab)
    expect(screen.getByLabelText(/Tạm dừng video|Phát tiếp video/i)).toBeInTheDocument()

    // Switch back to "Thử đồ" tab
    fireEvent.click(thuDoTab)
    expect(screen.getByText(/Mẫu thử 01 \/ 05/i)).toBeInTheDocument()
  })
})
