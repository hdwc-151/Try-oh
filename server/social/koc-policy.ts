/**
 * KOL/KOC (role 'koc') chỉ đăng outfit (qua KOC Studio, có duyệt), xem thống kê và hoa hồng: không kết bạn, theo dõi,
 * lập nhóm, xin ý kiến hay bình chọn. Admin không bị giới hạn.
 */
export const KOC_DENIED = 'Tài khoản KOL/KOC không dùng được tính năng này.'
/** Người dùng thường không kết bạn được với KOC (KOC không có vòng bạn bè). */
export const KOC_NOT_FRIENDABLE = 'Tài khoản KOL/KOC không nhận lời mời kết bạn.'
// 'post-create': bài KOC đi qua KOC Studio (/api/koc) để được duyệt trước khi đăng.
const BLOCKED = new Set(['request', 'group-save', 'poll-create', 'image-poll-create', 'poll-audience', 'vote', 'follow', 'post-create'])

/** true khi KOC không được thực hiện `action`; từ chối lời mời (decline/cancel) vẫn được. */
export const kocBlocked = (action: string, body: Record<string, unknown>): boolean =>
  BLOCKED.has(action) || (action === 'request-response' && body.decision === 'accept')
