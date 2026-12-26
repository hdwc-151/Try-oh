-- Duyệt bài KOC và duyệt sản phẩm KOC đề xuất.
-- * koc_posts / koc_post_items: bài KOC đi qua nháp -> chờ duyệt -> (lên lịch) -> đã đăng / bị từ chối.
--   Mỗi món trong bài gắn với một sản phẩm cửa hàng (đúng sản phẩm hoặc món tương tự). Khi bài được đăng,
--   server chèn một dòng social_posts cùng id; gỡ bài thì xoá dòng đó. Bài KOC đăng trước tính năng này
--   (không có dòng koc_posts) giữ nguyên.
-- * profiles.koc_trusted: "KOC tin cậy" (chỉ admin bật). Bài của KOC tin cậy tự đăng, một phần được
--   lấy mẫu để admin kiểm tra sau.
-- * shop_products: thêm trạng thái 'pending' (KOC đề xuất, chờ duyệt) và 'rejected', kèm ghi chú duyệt.
--   Sản phẩm hiện có giữ 'active'.
-- * Mở rộng loại thông báo và hành động trong nhật ký admin cho luồng duyệt.
-- Xoá tài khoản thì cascade từ auth.users.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/koc và /api/admin/koc. Chạy lại được.

-- KOC tin cậy.
alter table public.profiles add column if not exists koc_trusted boolean not null default false;

-- Sản phẩm chờ duyệt / bị từ chối.
alter table public.shop_products drop constraint if exists shop_products_status_check;
alter table public.shop_products add constraint shop_products_status_check
  check (status in ('active','hidden','pending','rejected'));
alter table public.shop_products add column if not exists review_note text;
alter table public.shop_products drop constraint if exists shop_products_review_note_check;
alter table public.shop_products add constraint shop_products_review_note_check
  check (review_note is null or char_length(review_note) <= 500);
alter table public.shop_products add column if not exists reviewed_by uuid references auth.users(id) on delete set null;
alter table public.shop_products add column if not exists reviewed_at timestamptz;
create index if not exists shop_products_reviewed_by_idx
  on public.shop_products(reviewed_by) where reviewed_by is not null;

-- Bài KOC (luồng duyệt riêng, tách khỏi social_posts).
create table if not exists public.koc_posts (
  id uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default '' check (char_length(title) <= 120),
  caption text not null default '' check (char_length(caption) <= 500),
  image_urls text[] not null check (cardinality(image_urls) between 1 and 5),
  style_tags text[] not null default '{}',
  occasion_tags text[] not null default '{}',
  status text not null default 'draft'
    check (status in ('draft','pending','scheduled','published','rejected')),
  -- 'full' = admin duyệt trước khi đăng; 'sampled' = KOC tin cậy tự đăng, có thể bị lấy mẫu kiểm tra sau.
  review_mode text check (review_mode is null or review_mode in ('full','sampled')),
  sampled boolean not null default false,
  sample_checked_at timestamptz,
  rights_confirmed boolean not null default false,
  affiliate_disclosed boolean not null default false,
  scheduled_at timestamptz,
  submitted_at timestamptz,
  published_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists koc_posts_owner_updated_idx
  on public.koc_posts(owner_id, updated_at desc);
create index if not exists koc_posts_status_submitted_idx
  on public.koc_posts(status, submitted_at);
-- Hàng "Duyệt mẫu": bài tự đăng được lấy mẫu nhưng chưa kiểm tra.
create index if not exists koc_posts_sample_queue_idx
  on public.koc_posts(published_at)
  where status = 'published' and sampled and sample_checked_at is null;
create index if not exists koc_posts_scheduled_idx
  on public.koc_posts(scheduled_at) where status = 'scheduled';
-- Tra theo khoá ảnh cho /uploads và hàng đợi dọn ảnh.
create index if not exists koc_posts_image_urls_idx
  on public.koc_posts using gin(image_urls);
create index if not exists koc_posts_reviewed_by_idx
  on public.koc_posts(reviewed_by) where reviewed_by is not null;

-- Từng món trong bài: nằm trên ảnh nào, gắn sản phẩm nào, đúng sản phẩm hay món tương tự.
create table if not exists public.koc_post_items (
  post_id uuid not null references public.koc_posts(id) on delete cascade,
  position smallint not null check (position between 0 and 19),
  image_index smallint not null default 0 check (image_index between 0 and 4),
  label text not null check (char_length(label) between 1 and 60),
  product_id uuid references public.shop_products(id) on delete set null,
  match_level text not null default 'exact' check (match_level in ('exact','similar')),
  primary key (post_id, position)
);
create index if not exists koc_post_items_product_idx on public.koc_post_items(product_id);

-- Thông báo kết quả duyệt bài / sản phẩm.
alter table public.social_notifications drop constraint if exists social_notifications_kind_check;
alter table public.social_notifications add constraint social_notifications_kind_check
  check (kind in ('request','poll','result',
                  'koc-post-approved','koc-post-rejected','product-approved','product-rejected'));

-- Hành động duyệt ghi vào nhật ký admin.
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check
  check (action in ('user.role_changed', 'user.status_changed', 'user.credits_changed', 'user.plan_changed',
                    'user.posts_hidden', 'report.resolved', 'report.dismissed',
                    'koc_post.approved', 'koc_post.rejected', 'koc_post.unpublished', 'koc_post.sample_passed',
                    'shop_product.approved', 'shop_product.rejected', 'user.koc_trust_changed'));

alter table public.koc_posts enable row level security;
alter table public.koc_post_items enable row level security;
revoke all on table public.koc_posts from anon, authenticated;
revoke all on table public.koc_post_items from anon, authenticated;
