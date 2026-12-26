-- Trigger auth.users không được ghi đè profiles.display_name mỗi lần auth.users đổi.
-- Trước đây on_auth_user_created chạy cả khi UPDATE (email, raw_user_meta_data) và tính lại tên
-- từ metadata (display_name -> full_name -> name -> phần trước @), nên đăng nhập Google làm mới
-- metadata hoặc đổi email sẽ ghi đè tên người dùng đã tự đặt.
-- Sau migration này:
--   * on_auth_user_created chỉ chạy khi INSERT, và không ghi đè hồ sơ đã có (on conflict do nothing).
--   * on_auth_user_updated chỉ đồng bộ email khi email đổi, và chỉ đổi tên khi
--     raw_user_meta_data.display_name thực sự đổi (đúng cách ứng dụng đổi tên:
--     SupabaseAuthService.updateProfile) và hợp lệ 2..50 ký tự. Không bao giờ lấy từ full_name/name/email.
-- Chạy trước khi deploy; chạy lại được.

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  candidate text;
begin
  candidate := left(btrim(coalesce(
    case when char_length(btrim(new.raw_user_meta_data ->> 'display_name')) >= 2 then new.raw_user_meta_data ->> 'display_name' end,
    case when char_length(btrim(new.raw_user_meta_data ->> 'full_name')) >= 2 then new.raw_user_meta_data ->> 'full_name' end,
    case when char_length(btrim(new.raw_user_meta_data ->> 'name')) >= 2 then new.raw_user_meta_data ->> 'name' end,
    -- Chỉ tài khoản có email thật mới lấy tên từ email.
    case when new.raw_app_meta_data ->> 'external_provider' is null then split_part(coalesce(new.email, ''), '@', 1) end
  )), 50);
  if char_length(candidate) < 2 then
    candidate := 'Người dùng';
  end if;

  insert into public.profiles (id, email, display_name, created_at)
  values (new.id, coalesce(new.email, ''), candidate, new.created_at)
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();

create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql
security definer set search_path = ''
as $$
declare
  old_name text;
  new_name text;
begin
  if new.email is distinct from old.email then
    update public.profiles set email = coalesce(new.email, '') where id = new.id;
  end if;

  old_name := old.raw_user_meta_data ->> 'display_name';
  new_name := btrim(new.raw_user_meta_data ->> 'display_name');
  if (new.raw_user_meta_data ->> 'display_name') is distinct from old_name
     and char_length(new_name) between 2 and 50 then
    update public.profiles set display_name = new_name where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email, raw_user_meta_data on auth.users
  for each row execute procedure public.handle_auth_user_updated();

revoke execute on function public.handle_new_auth_user() from public, anon, authenticated;
revoke execute on function public.handle_auth_user_updated() from public, anon, authenticated;
