-- Lưu quyền xem bình chọn (công khai / bạn bè / bạn bè ngoại trừ / cụ thể) để hiển thị và cho người tạo đổi lại.
-- Bình chọn cũ để null: server hiểu theo visibility cũ (public → công khai, còn lại → cụ thể).
alter table public.social_polls
  add column if not exists audience text check (audience in ('public', 'friends', 'friends_except', 'specific'));
