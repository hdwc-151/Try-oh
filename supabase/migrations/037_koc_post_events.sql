-- Số liệu bài KOC (bước 4, xem docs/koc-review.md).
-- koc_post_events ghi các lượt tương tác ẩn danh với bài KOC đã đăng:
-- * view: người dùng mở chi tiết bài (mỗi người tối đa 1 lượt/bài/ngày, không tính chủ bài).
-- * item_save: lưu một món vào "Muốn mua" từ bài (1 lượt/món/người/ngày).
-- * remix: phối lại bài trong phòng thử (position null = cả bài, có position = từng món; 1 lượt/người/ngày).
-- * click: bấm "Mua" một món qua /go (không cần đăng nhập nên không chống trùng; /go đã giới hạn theo IP).
-- dedupe_key chống đếm trùng; user_id chỉ dùng trong server, KOC không bao giờ thấy ai đã tương tác.
-- Xoá bài thì xoá số liệu theo; xoá tài khoản người xem thì giữ số liệu nhưng bỏ user_id.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/koc/stats. Chạy lại được.

create table if not exists public.koc_post_events (
  id bigint generated always as identity primary key,
  post_id uuid not null references public.koc_posts(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  position smallint check (position is null or position between 0 and 19),
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('view','item_save','remix','click')),
  day date not null,
  dedupe_key text,
  created_at timestamptz not null default now()
);
create unique index if not exists koc_post_events_dedupe_idx on public.koc_post_events(dedupe_key) where dedupe_key is not null;
create index if not exists koc_post_events_owner_day_idx on public.koc_post_events(owner_id, day);
create index if not exists koc_post_events_post_day_idx on public.koc_post_events(post_id, day);

-- Xu hướng người theo dõi đọc từ creator_follows theo ngày.
create index if not exists creator_follows_creator_created_idx on public.creator_follows(creator_id, created_at);

alter table public.koc_post_events enable row level security;
revoke all on table public.koc_post_events from anon, authenticated;
