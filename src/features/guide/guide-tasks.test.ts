import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findAnchor, lockReason, pickStep, visibleTasks, type GuideStep } from './guide-tasks'

const steps = (...list: [string, GuideStep['action']][]): GuideStep[] => list.map(([id, action]) => ({ id, action, body: id }))
const ready = (...ids: string[]) => (id: string) => ids.includes(id)

describe('pickStep', () => {
  it('chọn ô xa nhất đang bấm được', () => {
    const list = steps(['a', 'click'], ['b', 'click'], ['c', 'click'])
    expect(pickStep(list, ready('a', 'b'), [])?.id).toBe('b')
    expect(pickStep(list, ready(), [])).toBeNull()
  })

  it('ô "Tiếp" chặn các ô sau cho tới khi bấm', () => {
    const list = steps(['a', 'click'], ['b', 'ack'], ['c', 'click'])
    expect(pickStep(list, ready('a', 'b', 'c'), [])?.id).toBe('b')
    expect(pickStep(list, ready('a', 'b', 'c'), ['b'])?.id).toBe('c')
    expect(pickStep(list, ready('a', 'c'), [])?.id).toBe('c')
    expect(pickStep(list, ready('b'), ['b'])).toBeNull()
  })
})

describe('bảng việc', () => {
  it('khoá việc theo số món và số bộ', () => {
    expect(lockReason('add', { garments: 0, outfits: 0 })).toBeNull()
    expect(lockReason('try', { garments: 0, outfits: 0 })).toBe('Cần 1 món')
    expect(lockReason('post', { garments: 1, outfits: 0 })).toBe('Cần 1 bộ đã lưu')
    expect(lockReason('poll', { garments: 1, outfits: 1 })).toBe('Cần 2 bộ đã lưu')
    expect(lockReason('poll', { garments: 0, outfits: 2 })).toBeNull()
    expect(lockReason('try', { garments: null, outfits: 2 })).toBe('Đang tải…')
  })

  it('ẩn việc theo cờ tính năng', () => {
    const ids = (flags: Parameters<typeof visibleTasks>[0]) => visibleTasks(flags).map((task) => task.id)
    expect(ids({ tryOn: true, social: true })).toEqual(['add', 'try', 'post', 'poll'])
    expect(ids({ tryOn: false, social: false })).toEqual(['add'])
  })
})

describe('findAnchor', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
  })
  afterEach(() => {
    vi.restoreAllMocks()
    document.body.innerHTML = ''
  })

  it('có hộp thoại mở thì chỉ nhận nút trong hộp thoại, bỏ qua nút bị khoá', () => {
    document.body.innerHTML = `<button data-guide="add-open"></button>
      <div aria-modal="true"><button data-guide="add-extract" disabled></button><button data-guide="add-save"></button></div>`
    expect(findAnchor('add-open')).toBeNull()
    expect(findAnchor('add-extract')).toBeNull()
    expect(findAnchor('add-save')).not.toBeNull()
    document.querySelector('[aria-modal]')!.remove()
    expect(findAnchor('add-open')).not.toBeNull()
  })
})
