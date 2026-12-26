-- Dòng thu quyền hàm trong 038 giới hạn theo schema nên không có tác dụng: PUBLIC có EXECUTE từ quyền
-- mặc định toàn cục của PostgreSQL, chỉ thu được khi không ghi "in schema".
-- Chạy được nhiều lần. Chỉ ảnh hưởng hàm do role postgres tạo sau này; service_role vẫn có quyền riêng.
alter default privileges for role postgres revoke execute on functions from public;

revoke execute on function public.vn_unaccent(text) from public, anon, authenticated;

-- Hàm bật RLS tự động của Supabase, chỉ có ở một số project.
do $$
begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
