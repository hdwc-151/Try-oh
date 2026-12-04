-- Lưu thông tin nhận tiền theo thời điểm tạo đơn. RLS của payment_orders tiếp tục áp dụng.
alter table public.payment_orders
  drop constraint if exists payment_orders_provider_check;

alter table public.payment_orders
  add constraint payment_orders_provider_check check (provider in ('payos', 'momo', 'bank_transfer')),
  add column bank_transfer_details jsonb;

create unique index payment_orders_pending_bank_transfer
  on public.payment_orders (user_id, plan_id)
  where provider = 'bank_transfer' and status = 'pending';

create index payment_orders_bank_transfer_review
  on public.payment_orders (created_at)
  where provider = 'bank_transfer' and status = 'pending' and user_id is not null;
