-- Gia cố database theo báo cáo kiểm thử (14/12/2026): T5, T6, T7, T8, L10, L14.
-- Chạy được nhiều lần. Chạy migration này TRƯỚC khi deploy code ghi cột credit_ledger.generation_key.

-- T5. Backend dùng kết nối riêng (role postgres), không đi qua Data API, nên anon/authenticated
-- không cần quyền trực tiếp trên bảng nào. Chỉ giữ SELECT trên payment_orders cho authenticated
-- (policy payment_orders_select_own vẫn giới hạn mỗi người chỉ thấy đơn của mình).
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant select on public.payment_orders to authenticated;
-- Bảng, hàm, sequence tạo sau này không còn tự cấp quyền cho anon/authenticated.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from anon, authenticated, public;

-- T6. Mỗi lượt trừ credit có một khoá; lượt hoàn ghi cùng khoá để không hoàn quá số đã trừ.
alter table public.credit_ledger add column if not exists generation_key text;
create unique index if not exists credit_ledger_generation_reserved_once
  on public.credit_ledger(generation_key)
  where event_type = 'generation_reserved' and generation_key is not null;
create index if not exists credit_ledger_generation_key_idx
  on public.credit_ledger(user_id, generation_key)
  where generation_key is not null;

-- T8. Xoá tài khoản không xoá lịch sử credit nữa (giống payment_orders: chỉ ẩn danh).
alter table public.credit_ledger alter column user_id drop not null;
alter table public.credit_ledger drop constraint if exists credit_ledger_user_id_fkey;
alter table public.credit_ledger add constraint credit_ledger_user_id_fkey
  foreign key (user_id) references auth.users(id) on delete set null;

-- T7. Phiếu bầu phải trỏ tới phương án thuộc đúng bình chọn đó: ảnh trong social_poll_options
-- (bình chọn bằng ảnh) hoặc outfit trong social_polls.outfit_ids (bình chọn bằng outfit).
-- Hai loại dùng chung cột option_id nên kiểm tra bằng trigger thay cho một khoá ngoại.
create or replace function public.check_social_poll_vote_option()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.social_poll_options o where o.poll_id = new.poll_id and o.id = new.option_id)
     or exists (select 1 from public.social_polls p where p.id = new.poll_id and new.option_id = any(p.outfit_ids)) then
    return new;
  end if;
  raise exception 'Phương án bình chọn không thuộc bình chọn này.' using errcode = '23503';
end;
$$;
revoke execute on function public.check_social_poll_vote_option() from public, anon, authenticated;

-- Phiếu cũ trỏ tới phương án không thuộc bình chọn của nó không đếm được, nên bỏ đi trước.
delete from public.social_poll_votes v
where not exists (select 1 from public.social_poll_options o where o.poll_id = v.poll_id and o.id = v.option_id)
  and not exists (select 1 from public.social_polls p where p.id = v.poll_id and v.option_id = any(p.outfit_ids));

drop trigger if exists social_poll_votes_option_check on public.social_poll_votes;
create trigger social_poll_votes_option_check
  before insert or update of poll_id, option_id on public.social_poll_votes
  for each row execute function public.check_social_poll_vote_option();

-- L10. Không tự chặn, tự theo dõi, tự báo cáo; mỗi người chỉ có một báo cáo đang mở cho cùng một người.
delete from public.user_blocks where blocker_id = blocked_id;
delete from public.creator_follows where follower_id = creator_id;
update public.user_reports r set status = 'dismissed', resolution = 'Báo cáo trùng (gộp tự động)', resolved_at = now()
where r.status = 'open' and exists (
  select 1 from public.user_reports older
  where older.status = 'open' and older.reporter_id = r.reporter_id and older.target_id = r.target_id
    and (older.created_at, older.id) < (r.created_at, r.id)
);
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'user_blocks_not_self') then
    alter table public.user_blocks add constraint user_blocks_not_self check (blocker_id <> blocked_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'creator_follows_not_self') then
    alter table public.creator_follows add constraint creator_follows_not_self check (follower_id <> creator_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'user_reports_not_self') then
    -- NOT VALID: báo cáo cũ (nếu có) vẫn giữ để tra cứu; báo cáo mới bị kiểm tra.
    alter table public.user_reports add constraint user_reports_not_self check (reporter_id <> target_id) not valid;
  end if;
end $$;
create unique index if not exists user_reports_open_once
  on public.user_reports(reporter_id, target_id) where status = 'open';

-- L14. Index cho các khoá ngoại còn thiếu (advisor hiệu năng).
create index if not exists feature_flags_updated_by_idx on public.feature_flags(updated_by);
create index if not exists koc_post_events_user_idx on public.koc_post_events(user_id);
create index if not exists public_poll_links_option_a_idx on public.public_poll_links(option_a);
create index if not exists public_poll_links_option_b_idx on public.public_poll_links(option_b);
create index if not exists shop_product_events_user_idx on public.shop_product_events(user_id);
create index if not exists social_hidden_posts_post_idx on public.social_hidden_posts(post_id);

-- T15. Nhật ký admin ghi thêm mỗi lần tải sổ giao dịch.
alter table public.admin_audit_logs drop constraint if exists admin_audit_logs_action_check;
alter table public.admin_audit_logs add constraint admin_audit_logs_action_check
  check (action in ('user.role_changed', 'user.status_changed', 'user.credits_changed', 'user.plan_changed',
                    'user.posts_hidden', 'report.resolved', 'report.dismissed',
                    'koc_post.approved', 'koc_post.rejected', 'koc_post.unpublished', 'koc_post.sample_passed',
                    'shop_product.approved', 'shop_product.rejected', 'user.koc_trust_changed',
                    'feature_flag.changed', 'billing.ledger_exported'));
