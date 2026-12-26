import { GUIDE_TITLES, type GuideTask } from '../../../src/shared/guide/tasks';
import { t } from '@/i18n';

/** Các ô chỉ nút của app. `id` trùng với `GuideTarget` đặt trên màn hình; tên việc và luật chọn ô dùng chung với web. */
export const GUIDE_TASKS: GuideTask[] = [
  {
    id: 'add',
    title: GUIDE_TITLES.add,
    steps: [
      { id: 'wardrobe-mine', action: 'click', actionLabel: t('Mở'), body: t('Mở Tủ của tôi để thêm đồ.') },
      { id: 'add-open', action: 'click', actionLabel: t('Mở'), body: t('Bấm vào đây để thêm món đầu tiên.') },
      { id: 'add-photo', action: 'none', body: t('Chụp hoặc chọn ảnh rõ một món đồ, đủ sáng.') },
      { id: 'add-category', action: 'ack', body: t('Kiểm tra loại đồ. Chọn đúng loại thì AI nhận ra món dễ hơn.') },
      { id: 'add-extract', action: 'click', actionLabel: t('Thêm món'), body: t('AI tạo ảnh sản phẩm rồi cất vào tủ. Trừ 1 lượt.') },
    ],
  },
  {
    id: 'try',
    title: GUIDE_TITLES.try,
    steps: [
      { id: 'try-choose', action: 'click', actionLabel: t('Chọn đồ'), body: t('Bấm vào đây để chọn đồ trong tủ.') },
      { id: 'try-pick', action: 'none', body: t('Bấm vào món bạn muốn thử.') },
      { id: 'try-done', action: 'click', actionLabel: t('Vào Phòng thử'), body: t('Đã chọn món. Giờ vào Phòng thử.') },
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
      { id: 'poll-friends', action: 'click', actionLabel: t('Mở'), body: t('Gửi vài bộ cho bạn bè chọn giúp.') },
      { id: 'poll-link', action: 'click', actionLabel: t('Mở'), body: t('Chưa có bạn bè trên Fitsy thì gửi link, người nhận không cần tài khoản.') },
      { id: 'poll-pick', action: 'none', body: t('Chọn 2 bộ bạn đang phân vân.') },
      { id: 'poll-consent', action: 'none', body: t('Bật để người có link xem được hai ảnh trong 24 giờ.') },
      { id: 'poll-submit', action: 'click', actionLabel: t('Gửi'), body: t('Gửi đi và chờ mọi người chọn.') },
    ],
  },
];
