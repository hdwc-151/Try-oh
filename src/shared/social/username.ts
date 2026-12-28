/**
 * Tên đăng nhập hệ thống tự sinh khi người dùng chưa đặt (`user_` + mã 32 ký tự hex). Người xem không
 * đọc được gì từ nó nên giao diện không hiện; dùng tên hiển thị thay thế.
 */
const GENERATED_USERNAME = /^user_[0-9a-f]{32}$/i

export const isGeneratedUsername = (username: string | null | undefined): boolean =>
  !username || GENERATED_USERNAME.test(username)

/** `@tên` để hiện dưới tên hiển thị; `null` nếu chưa đặt tên đăng nhập (ẩn dòng đó). */
export const usernameHandle = (username: string | null | undefined): string | null =>
  isGeneratedUsername(username) ? null : `@${username}`

/** Cách gọi một người trong câu (thông báo, hộp xác nhận): `@tên` nếu đã đặt, không thì tên hiển thị. */
export const personMention = (person: { name: string; username?: string | null }): string =>
  usernameHandle(person.username) ?? person.name
