-- Hồ sơ gu phối đồ của người dùng (bộ luật gợi ý mới chạy trên máy chủ): phong cách và màu yêu thích,
-- phong cách và màu không bao giờ mặc, mức ưu tiên thoải mái 1–5. Trước đây sở thích onboarding chỉ nằm
-- trong localStorage của web. Xoá tài khoản thì cascade từ auth.users.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/style-profile và /api/outfit-recommendations. Chạy lại được.

create table if not exists public.style_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.style_profiles enable row level security;
revoke all on table public.style_profiles from anon, authenticated;
