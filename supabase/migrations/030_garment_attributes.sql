-- Thuộc tính món đồ do AI đọc từ ảnh (phong cách, độ trang trọng, độ ấm, màu, họa tiết, mùa,
-- vùng cơ thể, lớp áo, mã bộ gốc) và loại "Đồ một mảnh" (váy liền, jumpsuit, kimono, áo dài…).
-- Chạy được nhiều lần.

alter table public.garments add column if not exists attributes jsonb;

-- 001 khai báo check không đặt tên: Postgres tự đặt garments_category_check.
alter table public.garments drop constraint if exists garments_category_check;
alter table public.garments
  add constraint garments_category_check
  check (category in ('tops','outerwear','bottoms','onepiece','shoes','accessories'));

-- Tìm nhanh các món chưa có thuộc tính để chạy bổ sung.
create index if not exists idx_garments_user_missing_attributes
  on public.garments(user_id)
  where attributes is null;

-- Phiên thử trực tiếp lưu loại của món đồ đang thử: nhận thêm onepiece.
alter table public.live_preview_sessions drop constraint if exists live_preview_sessions_category_check;
alter table public.live_preview_sessions
  add constraint live_preview_sessions_category_check
  check (category in ('tops','outerwear','bottoms','onepiece','shoes','accessories'));
