-- Rà soát code main (15/12/2026): index và bảng phụ cho các truy vấn đang quét toàn bảng.
-- Chạy được nhiều lần. Chạy migration này TRƯỚC khi deploy server.

-- S5. Dùng lại thuộc tính AI theo hash ảnh (findAttributesByImageHash) chạy mỗi món khi gợi ý.
create index if not exists garments_vision_image_hash_idx
  on public.garments ((attributes->>'imageHash'))
  where attributes->>'source' = 'vision';

-- S10. Xoá bình chọn cascade sang social_hidden_polls theo poll_id (khoá chính bắt đầu bằng user_id).
create index if not exists social_hidden_polls_poll_idx
  on public.social_hidden_polls(poll_id);

-- S12. Tìm người dùng dạng %chuỗi% không dùng được btree; index trigram cho username và tên hiển thị.
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
create index if not exists social_profiles_username_trgm_idx
  on public.social_profiles using gin (public.vn_unaccent(username) extensions.gin_trgm_ops);
create index if not exists profiles_display_name_trgm_idx
  on public.profiles using gin (public.vn_unaccent(display_name) extensions.gin_trgm_ops);

-- S11. Danh sách bộ đồ sắp theo (created_at, id) để phân trang không trùng/sót.
create index if not exists saved_outfits_user_created_id_idx
  on public.saved_outfits(user_id, created_at desc, id desc);
