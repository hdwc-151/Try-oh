-- Mỗi lượt gợi ý phối đồ đã hiển thị, để đo tỉ lệ người dùng chọn bộ được gợi ý (áp dụng, lưu, mặc,
-- đối chiếu với outfit_feedback). Chỉ khi người dùng cho phép phân tích tủ đồ mới lưu id các bộ
-- (id món chính nối bằng ':'); không thì chỉ lưu số bộ đã hiện. Giữ ~120 ngày. Xoá tài khoản thì cascade.
-- Chạy migration này TRƯỚC khi deploy code ghi recommendation_impressions. Chạy lại được.

create table if not exists public.recommendation_impressions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  vibe text not null check (char_length(vibe) <= 20),
  shown smallint not null check (shown between 0 and 10),
  -- null khi chưa cho phép phân tích tủ đồ.
  outfit_ids text[] check (outfit_ids is null or cardinality(outfit_ids) <= 10),
  -- Số bộ người dùng đã bỏ qua trong phiên trước lượt này ("Bộ khác").
  excluded smallint not null default 0 check (excluded between 0 and 30),
  created_at timestamptz not null default now()
);
create index if not exists recommendation_impressions_user_created_idx
  on public.recommendation_impressions(user_id, created_at desc);

alter table public.recommendation_impressions enable row level security;
revoke all on table public.recommendation_impressions from anon, authenticated;
