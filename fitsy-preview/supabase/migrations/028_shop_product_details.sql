-- Bổ sung thông tin công khai do người quản lý sản phẩm cung cấp.
-- Quyền truy cập bảng tiếp tục áp dụng theo migration 019.
alter table public.shop_products
  add column shopping_details jsonb,
  add constraint shop_products_shopping_details_check check (
    shopping_details is null or (
      jsonb_typeof(shopping_details) = 'object' and octet_length(shopping_details::text) <= 4096
    )
  );
