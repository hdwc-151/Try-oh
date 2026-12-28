export const MAX_GROUPS_PER_OWNER = 50
/** Tính cả chủ nhóm. */
export const MAX_GROUP_MEMBERS = 100
export const MAX_OPEN_POLLS_PER_OWNER = 20
/** Tính trong 24 giờ gần nhất, kể cả bình chọn đã kết thúc: tạo rồi kết thúc liên tục vẫn bị chặn. */
export const MAX_DAILY_POLLS_PER_OWNER = 100

export const GROUP_LIMIT_MESSAGE = 'Bạn chỉ tạo được tối đa 50 nhóm.'
export const GROUP_MEMBER_LIMIT_MESSAGE = 'Mỗi nhóm có tối đa 100 thành viên.'
export const OPEN_POLL_LIMIT_MESSAGE = 'Bạn đang có 20 bình chọn chưa kết thúc. Hãy kết thúc hoặc xoá bớt rồi tạo tiếp.'
export const DAILY_POLL_LIMIT_MESSAGE = 'Bạn đã tạo nhiều bình chọn hôm nay. Vui lòng thử lại vào ngày mai.'

export const SOCIAL_WRITES_PER_MINUTE = 60
export const SOCIAL_WRITE_BURST = 60
export const MAX_WAITING_ACTIONS = 10
export const TOO_FAST_MESSAGE = 'Bạn thao tác quá nhanh. Vui lòng đợi một chút rồi thử lại.'
export const BUSY_MESSAGE = 'Hệ thống đang bận. Vui lòng thử lại sau ít phút.'

export const MAX_LIVE_POLL_LINKS = 10
/**
 * Đếm link chưa hết hạn quá 24 giờ. Link chỉ có hạn 1–24 giờ nên đây là số link tạo trong khoảng một
 * ngày; link đã thu hồi không còn dòng dữ liệu nên không tính.
 */
export const MAX_DAILY_POLL_LINKS = 30
export const MAX_BALLOTS_PER_LINK = 1000
export const MAX_NEW_VOTERS_PER_NETWORK = 20
export const POLL_LINK_RETENTION_MS = 7 * 24 * 3600000
export const POLL_FULL_MESSAGE = 'Bình chọn này đã nhận đủ số phiếu.'
export const NEW_VOTER_LIMIT_MESSAGE = 'Mạng của bạn đã có quá nhiều phiếu cho bình chọn này.'
export const LIVE_POLL_LINK_LIMIT_MESSAGE = 'Bạn đang có 10 liên kết bình chọn còn hạn. Hãy thu hồi bớt rồi tạo tiếp.'
export const DAILY_POLL_LINK_LIMIT_MESSAGE = 'Bạn đã tạo nhiều liên kết bình chọn hôm nay. Vui lòng thử lại vào ngày mai.'
