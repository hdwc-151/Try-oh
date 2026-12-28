// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { reportReasonText, REPORT_REASONS } from '../../src/shared/social/moderation'
import { parseReportSubject } from './report-subject.js'

const ID = 'dd22f986-2ba5-4d7f-b1c2-c93ecc48c414'

describe('parseReportSubject', () => {
  it('reads back what the apps write', () => {
    expect(parseReportSubject(reportReasonText(REPORT_REASONS[0], { kind: 'poll', id: ID }))).toEqual({ kind: 'poll', id: ID })
    expect(parseReportSubject(reportReasonText(REPORT_REASONS[1], { kind: 'post', id: ID }, 'mua bán'))).toEqual({ kind: 'post', id: ID })
    expect(parseReportSubject(reportReasonText(REPORT_REASONS[3], { kind: 'profile' }))).toEqual({ kind: 'profile' })
  })
  it('ignores free text and bad ids', () => {
    expect(parseReportSubject('Nội dung spam')).toBeNull()
    expect(parseReportSubject('[Bài đăng p9] Spam')).toBeNull()
  })
})
