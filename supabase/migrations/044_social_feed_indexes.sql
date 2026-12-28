-- Hiệu năng (14/12/2026), P5: index cho các truy vấn mảng của mạng xã hội. Chạy được nhiều lần.
-- Bảng tin lọc bài theo nhóm bằng `group_ids && $groups`; kiểm quyền ảnh bộ đồ tìm bình chọn bằng
-- `outfit_ids && $outfits`. Không có index GIN thì cả hai phải quét toàn bảng.
create index if not exists social_posts_group_ids_idx
  on public.social_posts using gin(group_ids)
  where visibility = 'groups' and hidden_at is null;
create index if not exists social_polls_outfit_ids_idx
  on public.social_polls using gin(outfit_ids);
