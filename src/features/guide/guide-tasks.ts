import { t } from '../../i18n'
import { filterGuideTasks, GUIDE_TITLES, type GuideTask } from '../../shared/guide/tasks'

export { isGuideTaskId, lockReason, pickStep, type GuideCounts, type GuideStatus, type GuideStep, type GuideTask, type GuideTaskId } from '../../shared/guide/tasks'

/** `id` của mỗi ô trùng giá trị thuộc tính data-guide của nút được chỉ. */
export const GUIDE_TASKS: GuideTask[] = [
  {
    id: 'add',
    title: GUIDE_TITLES.add,
    steps: [
      { id: 'add-open', action: 'click', actionLabel: t('Mở khung thêm món'), body: t('Bấm vào đây để thêm món đầu tiên.') },
      { id: 'add-photo', action: 'click', actionLabel: t('Chọn ảnh'), body: t('Chọn ảnh chụp rõ một món đồ, đủ sáng.') },
      { id: 'add-category', action: 'ack', body: t('Kiểm tra loại đồ. Chọn đúng loại thì AI nhận ra món dễ hơn.') },
      { id: 'add-extract', action: 'click', actionLabel: t('Tách nền'), body: t('AI tạo ảnh sản phẩm từ ảnh của bạn. Trừ 1 lượt.') },
      { id: 'add-name-empty', action: 'none', body: t('Đặt tên cho món này.') },
      { id: 'add-name', action: 'ack', body: t('Kiểm tra tên món. Chưa có thì đặt tên.') },
      { id: 'add-save', action: 'click', actionLabel: t('Lưu món đồ'), body: t('Xem lại ảnh rồi lưu vào tủ.') },
    ],
  },
  {
    id: 'try',
    title: GUIDE_TITLES.try,
    steps: [
      { id: 'try-pick', action: 'none', body: t('Bấm vào món bạn muốn thử.') },
      { id: 'try-go', action: 'click', actionLabel: t('Vào Phòng thử'), body: t('Đã chọn món. Giờ vào Phòng thử.') },
      { id: 'try-photo', action: 'click', actionLabel: t('Tải ảnh lên'), body: t('Tải một ảnh toàn thân, rõ người và đủ sáng.') },
      { id: 'try-consent', action: 'none', body: t('Đọc rồi tích vào ô này để cho phép dùng ảnh.') },
      { id: 'try-generate', action: 'click', actionLabel: t('Tạo ảnh'), body: t('Mọi thứ đã sẵn sàng. Trừ 1 lượt.') },
    ],
  },
  {
    id: 'post',
    title: GUIDE_TITLES.post,
    steps: [
      { id: 'post-open', action: 'click', actionLabel: t('Mở khung đăng'), body: t('Bấm vào đây để đăng bộ đồ.') },
      { id: 'post-pick', action: 'none', body: t('Chọn từ bộ đã lưu, hoặc lấy ảnh trong máy.') },
      { id: 'post-visibility', action: 'ack', body: t('Chọn ai được xem bài này.') },
      { id: 'post-submit', action: 'click', actionLabel: t('Đăng'), body: t('Xong rồi, đăng thôi.') },
    ],
  },
  {
    id: 'poll',
    title: GUIDE_TITLES.poll,
    steps: [
      { id: 'poll-friends', action: 'click', actionLabel: t('Xin ý kiến'), body: t('Gửi vài bộ cho bạn bè chọn giúp.') },
      { id: 'poll-link', action: 'click', actionLabel: t('Mở'), body: t('Chưa có bạn bè trên Fitsy thì gửi link, người nhận không cần tài khoản.') },
      { id: 'poll-pick', action: 'none', body: t('Chọn 2 bộ bạn đang phân vân.') },
      { id: 'poll-consent', action: 'none', body: t('Tích để người có link xem được hai ảnh trong 24 giờ.') },
      { id: 'poll-review', action: 'click', actionLabel: t('Xem lại'), body: t('Kiểm tra lại trước khi gửi.') },
      { id: 'poll-submit', action: 'click', actionLabel: t('Gửi'), body: t('Gửi đi và chờ mọi người chọn.') },
    ],
  },
]

export const visibleTasks = (flags: { tryOn: boolean; social: boolean }) => filterGuideTasks(GUIDE_TASKS, flags)

/**
 * Nút đang bấm được của một ô. Có hộp thoại mở thì chỉ nhận nút trong hộp thoại trên cùng:
 * lúc AI đang chạy, mọi nút trong đó bị khoá và không được chỉ xuống trang phía sau.
 */
export function findAnchor(id: string): HTMLElement | null {
  return visibleElements(`[data-guide="${id}"]`).find((element) => !element.matches(':disabled')) ?? null
}

/** Lỗi đang hiện trên màn hình. Lớp phủ của ô hướng dẫn làm mờ nó đi nên ô phải nhắc lại. */
export const findAlert = () => visibleElements('[role="alert"]').map((element) => element.textContent?.trim()).find(Boolean) ?? null

function visibleElements(selector: string): HTMLElement[] {
  const dialogs = document.querySelectorAll('[aria-modal="true"]')
  const root: ParentNode = dialogs[dialogs.length - 1] ?? document
  return Array.from(root.querySelectorAll<HTMLElement>(selector)).filter((element) => element.getClientRects().length > 0)
}
