-- Bình chọn người dùng đã báo cáo: ẩn với chính người báo cáo (không ảnh hưởng người khác).
-- Bài đăng đã báo cáo dùng bảng social_hidden_posts sẵn có (033).
-- Chạy migration này TRƯỚC khi deploy server. Chạy lại được.

create table if not exists public.social_hidden_polls (
  user_id uuid not null references public.profiles(id) on delete cascade,
  poll_id uuid not null references public.social_polls(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, poll_id)
);

alter table public.social_hidden_polls enable row level security;
revoke all on table public.social_hidden_polls from anon, authenticated;
