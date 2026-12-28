import type { RequestHandler } from 'express'
import { AuthError } from '../auth/auth-service.js'

/** Tab hoặc app mở từ tài khoản cũ gửi kèm id tài khoản đó: từ chối trước khi nhận ảnh. Client cũ không gửi header thì vẫn được. */
export const requireUploadAccount: RequestHandler = (request, _response, next) => {
  const expected = request.get('X-Fitsy-Account')
  next(expected && expected !== request.authUser.id
    ? new AuthError(409, 'Tài khoản đã thay đổi. Tải lại trang để tiếp tục.')
    : undefined)
}
