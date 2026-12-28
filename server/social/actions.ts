/** Mọi thao tác của POST /api/social/:action và /publish. Tên lạ bị từ chối trước khi chạm tới CSDL. */
export const SOCIAL_ACTIONS: ReadonlySet<string> = new Set([
  'settings', 'rotate-invite', 'request', 'request-response', 'unfriend', 'block', 'unblock', 'report',
  'group-save', 'group-leave', 'outfit-policy', 'post-create', 'post-delete', 'post-hide', 'post-unhide',
  'follow', 'unfollow', 'image-poll-create', 'poll-create', 'poll-audience', 'vote', 'poll-close',
  'poll-delete', 'poll-winner', 'notification-read', 'notification-delete',
])
