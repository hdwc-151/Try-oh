-- Trạng thái thiết lập ban đầu (onboarding) theo tài khoản: đã hoàn tất hoặc đã bỏ qua.
-- Trước đây chỉ lưu trong localStorage nên mỗi thiết bị/trình duyệt mới lại hiện lại hộp thiết lập.
-- Chưa có dòng = chưa quyết định (client hiện hộp thiết lập). Xoá tài khoản thì cascade từ auth.users.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/onboarding. Chạy lại được.

create table if not exists public.onboarding_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  status text not null check (status in ('completed', 'skipped')),
  decided_at timestamptz not null default now()
);

alter table public.onboarding_states enable row level security;
revoke all on table public.onboarding_states from anon, authenticated;
