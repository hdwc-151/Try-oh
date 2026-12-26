-- Tên món bằng cả tiếng Việt và tiếng Anh ({"vi": "...", "en": "..."}), do AI đặt khi tạo món.
-- null: món cũ hoặc người dùng tự đặt tên (khi đó luôn hiện cột name).
-- Chạy migration này TRƯỚC khi deploy server. Chạy lại được.

alter table public.garments add column if not exists name_i18n jsonb;
