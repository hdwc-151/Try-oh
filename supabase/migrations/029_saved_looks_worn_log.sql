-- "Lưu bộ" và "Mặc hôm nay" của thẻ gợi ý phối đồ trên app: trước chỉ lưu trên máy,
-- nay lưu theo tài khoản để cài lại app hay đổi máy không bị mất.
-- Chỉ chứa id món đồ (không FK tới garments: món bị xoá thì client tự lọc bỏ).
-- Xoá tài khoản thì cascade từ auth.users như saved_outfits; không phải dữ liệu cần giữ lại (008).
-- Chạy migration này TRƯỚC khi deploy code dùng /api/saved-looks và /api/worn-log. Chạy lại được.

create table if not exists public.saved_looks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  garment_ids text[] not null check (cardinality(garment_ids) between 2 and 8),
  created_at timestamptz not null default now()
);
create index if not exists saved_looks_user_created_idx
  on public.saved_looks(user_id, created_at desc);

-- Một dòng mỗi ngày (theo giờ Việt Nam của client); server chỉ giữ vài ngày gần nhất.
create table if not exists public.outfit_worn_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  worn_on date not null,
  garment_ids text[] not null check (cardinality(garment_ids) between 1 and 8),
  updated_at timestamptz not null default now(),
  primary key (user_id, worn_on)
);

alter table public.saved_looks enable row level security;
alter table public.outfit_worn_log enable row level security;
revoke all on table public.saved_looks from anon, authenticated;
revoke all on table public.outfit_worn_log from anon, authenticated;
