-- F17, F36, F44. Lượt miễn phí của tài khoản đã xoá, và dọn ảnh khi tài khoản bị xoá.
-- Chạy migration này TRƯỚC khi deploy code đọc deleted_account_credits. Chạy lại được.

-- Xoá tài khoản rồi đăng ký lại cùng email không được thêm 5 lượt mới. Chỉ giữ mã băm có khoá của email
-- (server/admin/account-hash.ts), không giữ email; backend xoá dòng quá 12 tháng.
create table if not exists public.deleted_account_credits (
  email_hash text primary key,
  credits_left integer not null check (credits_left >= 0),
  deleted_at timestamptz not null default now()
);
create index if not exists deleted_account_credits_deleted_idx on public.deleted_account_credits(deleted_at);

-- Chỉ backend (role postgres) đọc/ghi.
alter table public.deleted_account_credits enable row level security;
revoke all on table public.deleted_account_credits from anon, authenticated;

-- 'account_recreated': số lượt bị trừ khi tài khoản mới khớp một tài khoản đã xoá.
alter table public.credit_ledger drop constraint if exists credit_ledger_event_type_check;
alter table public.credit_ledger add constraint credit_ledger_event_type_check
  check (event_type in ('generation_reserved','generation_refunded','subscription_granted','subscription_expired','admin_adjustment','account_recreated'));

-- Các dòng trỏ tới ảnh bị cascade xoá cùng auth.users, nên khoá ảnh được xếp hàng dọn ngay trong lệnh xoá:
-- ảnh vừa tải lên sau khi backend lấy danh sách cũng không bị bỏ quên. Hoãn 10 phút vì có thể còn ảnh đang ghi dở.
create or replace function public.queue_images_before_user_delete()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
begin
  insert into public.storage_cleanup_queue (image_key, reason, next_attempt_at)
  select distinct images.key, 'account_deleted'::text, now() + interval '10 minutes'
  from (
    select unnest(array[front_original_key, front_processed_key, back_original_key, back_processed_key]) as key
      from public.garments where user_id = old.id
    union all select image_key from public.person_images where user_id = old.id
    union all select image_key from public.person_image_history where user_id = old.id
    union all select jsonb_path_query(results, '$[*].imageKey') #>> '{}' from public.person_image_history where user_id = old.id
    union all select image_key from public.try_on_images where user_id = old.id
    union all select unnest(array[front_image_key, back_image_key]) from public.saved_outfits where user_id = old.id
    union all select image_key from public.temporary_images where owner_id = old.id
    union all select substr(urls.url, char_length('/uploads/') + 1) from (
      select avatar as url from public.social_profiles where user_id = old.id
      union all select unnest(image_urls) from public.social_posts where owner_id = old.id
      union all select unnest(image_urls) from public.koc_posts where owner_id = old.id
      union all select o.image_url from public.social_poll_options o join public.social_polls p on p.id = o.poll_id where p.owner_id = old.id
    ) urls where urls.url like '/uploads/%'
  ) images
  where images.key <> ''
  on conflict (image_key) do nothing;
  return old;
exception when others then
  -- Không để lỗi dọn ảnh chặn việc xoá tài khoản.
  raise warning 'queue_images_before_user_delete: %', sqlerrm;
  return old;
end;
$$;
revoke execute on function public.queue_images_before_user_delete() from public, anon, authenticated;

drop trigger if exists on_auth_user_deleted on auth.users;
create trigger on_auth_user_deleted
  before delete on auth.users
  for each row execute function public.queue_images_before_user_delete();
