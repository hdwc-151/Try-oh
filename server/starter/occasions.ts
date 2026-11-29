import type { WardrobeItem } from './types.js'

type Formality = WardrobeItem['formality']
type Range = readonly [Formality, Formality]
interface OccasionGroup {
  label: string
  formality: Range
  contexts: Record<string, { label: string; formality?: Range }>
}

// A leaf inherits its parent's range unless it supplies a narrower or different one.
export const occasionTree = {
  everyday: {
    label: 'Sinh hoạt', formality: [1, 3],
    contexts: {
      leisure: { label: 'Đi dạo' },
      campus: { label: 'Đi học', formality: [2, 3] },
    },
  },
  professional: {
    label: 'Công việc', formality: [3, 4],
    contexts: {
      office: { label: 'Đi làm' },
      interview: { label: 'Phỏng vấn', formality: [4, 5] },
    },
  },
  social: {
    label: 'Gặp gỡ và sự kiện', formality: [3, 5],
    contexts: {
      dinner: { label: 'Ăn tối cùng bạn', formality: [2, 4] },
      reception: { label: 'Dự tiệc trang trọng', formality: [4, 5] },
    },
  },
} as const satisfies Record<string, OccasionGroup>

const profiles = new Map<string, { label: string; range: Range }>()
export const occasionGroups = Object.entries(occasionTree).map(([groupId, group]) => {
  const contexts = Object.entries(group.contexts).map(([key, leaf]) => {
    const id = groupId + '/' + key
    const range = 'formality' in leaf ? leaf.formality : group.formality
    profiles.set(id, { label: leaf.label, range })
    return { id, label: leaf.label }
  })
  return { id: groupId, label: group.label, contexts }
})

/** Distance from the target on the existing five-point formality scale. */
export function occasionAdjustment(primary: readonly WardrobeItem[], occasion?: string) {
  const profile = occasion && profiles.get(occasion)
  if (!profile || !primary.length) return undefined
  const [min, max] = profile.range
  const distance = primary.reduce((sum, item) =>
    sum + Math.max(min - item.formality, item.formality - max, 0), 0) / primary.length
  return {
    penalty: distance * 4,
    reason: distance === 0
      ? `${profile.label}: độ trang trọng của các món chính phù hợp.`
      : `${profile.label}: ưu tiên món chính có độ trang trọng từ ${min} đến ${max}/5.`,
  }
}
