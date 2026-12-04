-- Cửa hàng affiliate (bản chưa có Open API): admin/KOC dán link affiliate Shopee lấy từ portal
-- (s.shopee.vn/...) hoặc import file Excel/CSV. Người dùng bấm mua đi qua /go/:id để app tự đếm click.
-- Hoa hồng về tài khoản affiliate đã tạo link; đối soát đơn bằng file "Báo cáo chuyển đổi" theo Sub_id.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/shop. Chạy lại được.

create table if not exists public.shop_products (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  platform text not null default 'shopee' check (platform in ('shopee')),
  title text not null check (char_length(title) between 1 and 200),
  -- Giá bán tại thời điểm dán link (VNĐ). Giá thật có thể đổi, UI ghi "tham khảo".
  price_vnd integer check (price_vnd between 0 and 1000000000),
  -- Ảnh trên CDN của Shopee; null thì UI hiện ô trống.
  image_url text check (image_url is null or char_length(image_url) <= 1000),
  affiliate_url text not null check (char_length(affiliate_url) <= 1000),
  sub_id text check (sub_id is null or sub_id ~ '^[A-Za-z0-9]{1,50}$'),
  status text not null default 'active' check (status in ('active','hidden')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists shop_products_owner_url_idx
  on public.shop_products(owner_id, affiliate_url);
create index if not exists shop_products_status_created_idx
  on public.shop_products(status, created_at desc);

-- Một dòng mỗi lượt bấm mua. user_id null khi bấm từ link chia sẻ ra ngoài.
create table if not exists public.shop_product_events (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.shop_products(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  kind text not null check (kind in ('click')),
  created_at timestamptz not null default now()
);
create index if not exists shop_product_events_product_created_idx
  on public.shop_product_events(product_id, created_at desc);

alter table public.shop_products enable row level security;
alter table public.shop_product_events enable row level security;
revoke all on table public.shop_products from anon, authenticated;
revoke all on table public.shop_product_events from anon, authenticated;
