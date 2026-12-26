-- Lựa chọn của người dùng về việc cho Fitsy phân tích tủ đồ: gửi ảnh món đồ cho AI để chấm thuộc tính
-- (phong cách, màu, độ ấm…) và học gu từ hành vi (áp dụng, bỏ qua, đổi món). Chưa có dòng = chưa hỏi.
-- Không cho phép thì máy chủ không gọi AI chấm thuộc tính, không ghi tín hiệu hành vi; gợi ý vẫn chạy
-- bằng thuộc tính mặc định theo loại đồ. Xoá tài khoản thì cascade từ auth.users.
-- Chạy migration này TRƯỚC khi deploy code dùng /api/wardrobe-analysis-consent. Chạy lại được.

create table if not exists public.wardrobe_analysis_consents (
  user_id uuid primary key references auth.users(id) on delete cascade,
  allowed boolean not null,
  decided_at timestamptz not null default now()
);

alter table public.wardrobe_analysis_consents enable row level security;
revoke all on table public.wardrobe_analysis_consents from anon, authenticated;
