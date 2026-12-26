-- Tín hiệu hành vi để gợi ý học theo gu từng người: bấm "Thử ngay"/áp dụng một bộ, đổi một món,
-- bấm "Bộ khác", lưu bộ, ghi đã mặc. Chỉ chứa id món đồ (không FK: món bị xoá thì bỏ qua khi tính).
-- Server chỉ giữ ~120 ngày gần nhất và tối đa 1000 sự kiện mỗi người. Xoá tài khoản thì cascade.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/outfit-feedback. Chạy lại được.

create table if not exists public.outfit_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('applied','worn','saved','swapped','skipped')),
  garment_ids text[] not null check (cardinality(garment_ids) between 1 and 8),
  -- Với 'swapped': món người dùng đổi đi (không hợp với các món còn lại).
  removed_id text,
  created_at timestamptz not null default now()
);
create index if not exists outfit_feedback_user_created_idx
  on public.outfit_feedback(user_id, created_at desc);

alter table public.outfit_feedback enable row level security;
revoke all on table public.outfit_feedback from anon, authenticated;
