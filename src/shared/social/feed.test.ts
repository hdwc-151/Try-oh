import { describe, expect, it } from 'vitest'
import { mergeFeed } from './feed'
import { REPORT_REASONS, reportReasonText } from './moderation'

describe('mergeFeed', () => {
  it('trộn bài và bình chọn theo thời gian, bình chọn cần mình chọn lên đầu', () => {
    const posts = [{ id: 'p1', createdAt: 3 }, { id: 'p2', createdAt: 1 }]
    const polls = [{ id: 'v1', createdAt: 2, open: false }, { id: 'v2', createdAt: 0, open: true }]
    expect(mergeFeed(posts, polls).map((entry) => entry.id)).toEqual(['p1', 'v1', 'p2', 'v2'])
    expect(mergeFeed(posts, polls, (poll) => poll.open).map((entry) => entry.id)).toEqual(['v2', 'p1', 'v1', 'p2'])
  })
})

describe('reportReasonText', () => {
  it('ghi rõ đối tượng bị báo cáo và đủ dài cho máy chủ', () => {
    expect(reportReasonText(REPORT_REASONS[1], { kind: 'post', id: 'abc' }, '  mua bán  ')).toBe('[Bài đăng abc] Spam hoặc quảng cáo: mua bán')
    expect(reportReasonText(REPORT_REASONS[0], { kind: 'profile' }).length).toBeGreaterThanOrEqual(5)
  })
})
