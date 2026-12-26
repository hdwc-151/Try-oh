-- Cảm hứng từ bài KOC (bước 3, xem docs/koc-review.md).
-- * koc_post_items.category: loại món (áo, quần, giày...) để phòng thử biết món nào thay món nào khi "Phối lại".
-- * koc_posts.report_hidden_at: bài đang tạm ẩn vì nhiều người báo sai sản phẩm (published -> pending,
--   chờ duyệt lại). Duyệt lại thì xoá mốc này.
-- * koc_post_saves: người dùng lưu bài KOC ("Lưu bài").
-- * wishlist_products: sản phẩm người dùng muốn mua ("Lưu" từng món), kèm bài KOC nguồn nếu có.
-- * koc_item_reports: báo "sản phẩm không đúng" cho từng món. Mỗi người báo một lần mỗi món.
--   Đủ số người báo khác nhau (KOC_REPORT_HIDE_THRESHOLD, mặc định 3) thì bài tự tạm ẩn.
--   Danh tính người báo không bao giờ trả cho KOC hay trong màn duyệt.
-- * saved_outfits: lưu các món tạm từ bài KOC (koc_items) và bài nguồn cảm hứng; inspiration_credit
--   = người dùng có muốn ghi tên KOC khi chia sẻ bộ đồ hay không.
-- * Thêm loại thông báo 'koc-post-report-hidden'.
-- Xoá tài khoản thì cascade từ auth.users.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/koc-feed/inspiration và "Phối lại". Chạy lại được.

-- Loại món trong bài KOC (không bắt buộc).
alter table public.koc_post_items add column if not exists category text;
alter table public.koc_post_items drop constraint if exists koc_post_items_category_check;
alter table public.koc_post_items add constraint koc_post_items_category_check
  check (category is null or category in ('tops','outerwear','bottoms','onepiece','shoes','accessories'));

-- Bài tạm ẩn do báo cáo.
alter table public.koc_posts add column if not exists report_hidden_at timestamptz;

-- Bảng tin "Cảm hứng": bài đã đăng, mới nhất trước.
create index if not exists koc_posts_published_feed_idx
  on public.koc_posts(published_at desc, id desc) where status = 'published';

-- Bài KOC đã lưu.
create table if not exists public.koc_post_saves (
  user_id uuid not null references auth.users(id) on delete cascade,
  post_id uuid not null references public.koc_posts(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, post_id)
);
create index if not exists koc_post_saves_post_idx on public.koc_post_saves(post_id);

-- Sản phẩm muốn mua.
create table if not exists public.wishlist_products (
  user_id uuid not null references auth.users(id) on delete cascade,
  product_id uuid not null references public.shop_products(id) on delete cascade,
  source_post_id uuid references public.koc_posts(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists wishlist_products_product_idx on public.wishlist_products(product_id);
create index if not exists wishlist_products_source_post_idx
  on public.wishlist_products(source_post_id) where source_post_id is not null;

-- Báo sản phẩm không đúng.
create table if not exists public.koc_item_reports (
  id uuid primary key,
  post_id uuid not null references public.koc_posts(id) on delete cascade,
  position smallint not null check (position between 0 and 19),
  product_id uuid references public.shop_products(id) on delete set null,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('wrong-color','wrong-style','wrong-material','wrong-brand','other')),
  note text check (note is null or char_length(note) <= 300),
  status text not null default 'open' check (status in ('open','resolved')),
  created_at timestamptz not null default now(),
  unique (post_id, position, reporter_id)
);
create index if not exists koc_item_reports_open_idx
  on public.koc_item_reports(post_id) where status = 'open';
create index if not exists koc_item_reports_reporter_idx on public.koc_item_reports(reporter_id);
create index if not exists koc_item_reports_product_idx
  on public.koc_item_reports(product_id) where product_id is not null;

-- Bộ đồ phối lại từ bài KOC.
alter table public.saved_outfits add column if not exists koc_items jsonb not null default '[]'::jsonb;
alter table public.saved_outfits add column if not exists inspiration_post_id uuid
  references public.koc_posts(id) on delete set null;
alter table public.saved_outfits add column if not exists inspiration_credit boolean not null default false;
create index if not exists saved_outfits_inspiration_post_idx
  on public.saved_outfits(inspiration_post_id) where inspiration_post_id is not null;

-- Thông báo bài bị tạm ẩn do báo cáo.
alter table public.social_notifications drop constraint if exists social_notifications_kind_check;
alter table public.social_notifications add constraint social_notifications_kind_check
  check (kind in ('request','poll','result',
                  'koc-post-approved','koc-post-rejected','product-approved','product-rejected',
                  'koc-post-report-hidden'));

alter table public.koc_post_saves enable row level security;
alter table public.wishlist_products enable row level security;
alter table public.koc_item_reports enable row level security;
revoke all on table public.koc_post_saves from anon, authenticated;
revoke all on table public.wishlist_products from anon, authenticated;
revoke all on table public.koc_item_reports from anon, authenticated;
