-- F23. Lượt tách đồ chạy nền đang giữ credit. Dòng bị xoá khi lượt kết thúc; máy chủ dừng giữa chừng thì dòng còn lại
-- và job dọn (server/index.ts) hoàn credit cho dòng không được chạm tới quá 15 phút.
-- Chạy migration này TRƯỚC khi deploy code ghi extraction_reservations. Chạy lại được.

create table if not exists public.extraction_reservations (
  -- Trùng credit_ledger.generation_key của lượt trừ.
  credit_key text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  amount integer not null check (amount > 0),
  created_at timestamptz not null default now(),
  -- Tiến trình đang chạy lượt này cập nhật định kỳ, để lượt chạy lâu không bị hoàn nhầm.
  touched_at timestamptz not null default now()
);
create index if not exists extraction_reservations_user_idx on public.extraction_reservations(user_id);
create index if not exists extraction_reservations_touched_idx on public.extraction_reservations(touched_at);

-- Chỉ backend (role postgres) đọc/ghi.
alter table public.extraction_reservations enable row level security;
revoke all on table public.extraction_reservations from anon, authenticated;
