-- F37. Bỏ bảng social_state cũ (một dòng JSON chứa ngày sinh, bạn bè, báo cáo của mọi người dùng). Migration 009 đã
-- chép dữ liệu sang bảng quan hệ và không code nào còn đọc bảng này, nên người xoá tài khoản vẫn còn dữ liệu ở đây.
-- Chạy lại được. Chỉ xoá khi social_profiles đã có dữ liệu hoặc bảng cũ rỗng; nếu không thì giữ lại và báo NOTICE.

do $$
begin
  if to_regclass('public.social_state') is null then
    return;
  end if;
  if exists (select 1 from public.social_profiles)
     or not exists (
       select 1 from public.social_state s, jsonb_each(s.data) entry
       where entry.value not in ('[]'::jsonb, '{}'::jsonb, 'null'::jsonb)
     ) then
    drop table public.social_state;
  else
    raise notice 'Giữ lại public.social_state: social_profiles đang trống. Kiểm tra migration 009 rồi chạy lại file này.';
  end if;
end $$;
