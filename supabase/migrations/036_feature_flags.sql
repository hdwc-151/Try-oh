-- Cờ tính năng bật/tắt từ trang admin (KOC, cửa hàng, mạng xã hội, các tính năng tốn chi phí AI, thanh toán).
-- Cờ chưa có dòng nào dùng giá trị mặc định trong code (FEATURE_KOC cho KOC, còn lại bật).
-- Chạy migration này TRƯỚC khi deploy code dùng /api/config và /api/admin/feature-flags. Chạy lại được.

create table if not exists public.feature_flags (
  key text primary key,
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.feature_flags enable row level security;
revoke all on table public.feature_flags from anon, authenticated;

alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check
  check (action in ('user.role_changed', 'user.status_changed', 'user.credits_changed', 'user.plan_changed',
                    'user.posts_hidden', 'report.resolved', 'report.dismissed',
                    'koc_post.approved', 'koc_post.rejected', 'koc_post.unpublished', 'koc_post.sample_passed',
                    'shop_product.approved', 'shop_product.rejected', 'user.koc_trust_changed',
                    'feature_flag.changed'));
