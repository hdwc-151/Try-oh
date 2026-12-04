import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { OutfitRecommendationModal } from './OutfitRecommendationModal'
import type { Garment } from '../../../types/fitting-room'

const mockGarments: Garment[] = [
  {
    id: 'top-1',
    name: 'Áo thun trắng cotton',
    category: 'tops',
    frontOriginalUrl: '/mock/top1.jpg',
    frontProcessedUrl: '/mock/top1.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
  {
    id: 'bottom-1',
    name: 'Quần tây xám chỉn chu',
    category: 'bottoms',
    frontOriginalUrl: '/mock/bot1.jpg',
    frontProcessedUrl: '/mock/bot1.png',
    backOriginalUrl: null,
    backProcessedUrl: null,
    createdAt: '2026-01-01',
  },
]

describe('OutfitRecommendationModal - Anti-regression for Occasion Chips', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders exactly one chip per occasion without any duplicate chips', () => {
    render(
      <OutfitRecommendationModal
        open={true}
        garments={mockGarments}
        onClose={vi.fn()}
        onApplyOutfit={vi.fn()}
      />
    )

    const toolbar = screen.getByRole('toolbar', { name: /Bộ lọc nhanh/i })
    expect(toolbar).toBeInTheDocument()

    // Find all buttons inside the toolbar
    const buttons = within(toolbar).getAllByRole('button')

    // Extract occasion chip labels (excluding weather button)
    const occasionLabels = ['Dạo phố', 'Đi làm', 'Dự tiệc', 'Thể thao']
    const matchedChips: { [key: string]: HTMLElement[] } = {}

    occasionLabels.forEach((label) => {
      matchedChips[label] = buttons.filter((btn) => btn.textContent?.includes(label))
    })

    // Verify each occasion appears EXACTLY ONCE
    occasionLabels.forEach((label) => {
      expect(
        matchedChips[label],
        `Expected exactly 1 chip for "${label}", but found ${matchedChips[label].length}`
      ).toHaveLength(1)
    })

    // Verify there are no dashed duplicate chips for "Đi làm" or "Dạo phố"
    const allButtonTexts = buttons.map((btn) => btn.textContent || '')
    const uniqueOccasionNames = new Set(
      allButtonTexts
        .map((text) => occasionLabels.find((label) => text.includes(label)))
        .filter(Boolean)
    )
    expect(uniqueOccasionNames.size).toBe(occasionLabels.length)
  })

  it('merges calendar schedule indicator ("Hôm nay" / chấm tím) into the matching occasion chip without creating an extra chip', () => {
    render(
      <OutfitRecommendationModal
        open={true}
        garments={mockGarments}
        onClose={vi.fn()}
        onApplyOutfit={vi.fn()}
      />
    )

    const toolbar = screen.getByRole('toolbar', { name: /Bộ lọc nhanh/i })
    const homNayBadge = within(toolbar).getByText('Hôm nay')
    expect(homNayBadge).toBeInTheDocument()

    // The "Hôm nay" badge must be inside an occasion button (either "Đi làm" on weekdays or "Dạo phố" on weekends)
    const parentButton = homNayBadge.closest('button')
    expect(parentButton).not.toBeNull()
    const buttonText = parentButton?.textContent || ''
    expect(buttonText.includes('Đi làm') || buttonText.includes('Dạo phố')).toBe(true)

    // Total occasion buttons must be strictly 4
    const buttons = within(toolbar).getAllByRole('button')
    // 1 weather button + 4 occasion buttons = 5 total buttons in toolbar
    expect(buttons).toHaveLength(5)
  })

  it('updates selected occasion when clicking an occasion chip', () => {
    render(
      <OutfitRecommendationModal
        open={true}
        garments={mockGarments}
        onClose={vi.fn()}
        onApplyOutfit={vi.fn()}
      />
    )

    const toolbar = screen.getByRole('toolbar', { name: /Bộ lọc nhanh/i })
    const workButton = within(toolbar).getByRole('button', { name: /Đi làm/i })
    const partyButton = within(toolbar).getByRole('button', { name: /Dự tiệc/i })

    // Click "Dự tiệc"
    fireEvent.click(partyButton)
    expect(partyButton).toHaveAttribute('aria-pressed', 'true')
    expect(workButton).toHaveAttribute('aria-pressed', 'false')

    // Click "Đi làm"
    fireEvent.click(workButton)
    expect(workButton).toHaveAttribute('aria-pressed', 'true')
    expect(partyButton).toHaveAttribute('aria-pressed', 'false')
  })
})
