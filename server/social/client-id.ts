const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

/**
 * Mã app tạo trước khi gửi, dùng làm id của bài đăng hoặc bình chọn. App gửi lại sau khi mất mạng hay tải lại
 * trang vẫn dùng mã cũ, nên không tạo ra bài thứ hai.
 */
export const readClientId = (value: unknown): string | null => typeof value === 'string' && UUID.test(value) ? value.toLowerCase() : null

export const CREATE_ACTIONS: ReadonlySet<string> = new Set(['post-create', 'image-poll-create', 'poll-create'])
