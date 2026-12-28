-- Quyền riêng tư mạng xã hội: thời điểm vào nhóm, và dọn link bình chọn công khai đã hết hạn.
-- Chạy được nhiều lần. Chạy migration này TRƯỚC khi deploy code đọc friend_group_members.joined_at.

-- Bài chia sẻ cho nhóm chỉ hiện nếu đăng sau khi cả người đăng lẫn người xem vào nhóm (lần vào hiện tại).
-- Thành viên đang có trong nhóm nhận mốc 1970 nên vẫn thấy đúng những bài đang thấy.
alter table public.friend_group_members
  add column if not exists joined_at timestamptz not null default timestamptz '1970-01-01 00:00:00+00';
alter table public.friend_group_members alter column joined_at set default now();

-- Tác vụ nền xoá link hết hạn của mọi người; index sẵn có bắt đầu bằng owner.
create index if not exists public_poll_links_expires_idx on public.public_poll_links(expires);
