-- Bài người dùng đã "Ẩn" khỏi bảng tin của riêng họ (không ảnh hưởng người khác).
-- Chạy migration này TRƯỚC khi deploy server. Chạy lại được.

create table if not exists public.social_hidden_posts (
  user_id uuid not null references public.profiles(id) on delete cascade,
  post_id uuid not null references public.social_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);

alter table public.social_hidden_posts enable row level security;
revoke all on table public.social_hidden_posts from anon, authenticated;
