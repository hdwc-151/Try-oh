-- Lịch sử ảnh toàn thân: giữ tối đa 5 ảnh gần nhất mỗi người (tính cả ảnh đang dùng).
-- Mỗi ảnh mang theo kết quả thử đồ của chính nó (`results`), chụp lại lúc người dùng đổi
-- sang ảnh khác; chọn lại ảnh thì server đưa kết quả đó về try_on_images.
-- person_images vẫn là "ảnh đang dùng"; bảng này không thay thế nó.
-- Xoá tài khoản thì cascade từ auth.users như person_images.

create table if not exists public.person_image_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  image_key text not null,
  width integer not null check (width > 0),
  height integer not null check (height > 0),
  warnings text[] not null default '{}',
  -- [{angle, imageUrl, imageKey, createdAt}]; rỗng với ảnh đang dùng.
  results jsonb not null default '[]'::jsonb check (jsonb_typeof(results) = 'array'),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  unique (user_id, image_key)
);
create index if not exists person_image_history_user_used_idx
  on public.person_image_history(user_id, last_used_at desc);
-- Job dọn kho hỏi "khoá này còn được dùng không" theo image_key và theo ảnh kết quả.
create index if not exists person_image_history_image_key_idx
  on public.person_image_history(image_key);
create index if not exists person_image_history_results_idx
  on public.person_image_history using gin (results jsonb_path_ops);

alter table public.person_image_history enable row level security;
revoke all on table public.person_image_history from anon, authenticated;

-- Ảnh đang dùng của người dùng hiện có trở thành mục đầu tiên trong lịch sử.
insert into public.person_image_history (user_id, image_key, width, height, warnings, created_at, last_used_at)
select user_id, image_key, width, height, warnings, created_at, created_at
from public.person_images
on conflict (user_id, image_key) do nothing;
