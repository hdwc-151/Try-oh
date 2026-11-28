# Đóng góp vào Try-oh

Repo tích hợp cá nhân là `hdwc-151/Try-oh`. Công việc về giao diện web nằm ở `src/`, API ở `server/`, ứng dụng Expo ở `mobile/` và migration ở `supabase/migrations/`. Trao đổi phạm vi với chủ repo trước khi tạo một commit và gửi nhánh.

## Kiểm tra thay đổi

1. Tạo nhánh tính năng từ đúng mốc sản phẩm. Kiểm tra diff và lockfile trước khi chạy thử.
2. Với web/API, dùng phiên bản Node của CI, chạy `npm ci`, `npm test` và `npm run build`. Với mobile, cài dependency từ lockfile trong `mobile/` rồi chạy `npm run mobile:check`.
3. Khi thêm migration, lấy số kế tiếp tại thời điểm tích hợp và chạy thử trên DB có dữ liệu cũ. Try-oh hiện có 001–016. Fitsy ở 0bd127e có 001–021 và đánh số khác. Đối chiếu nội dung từng migration theo [hướng dẫn database](docs/DATABASE.md) trước khi chuyển thay đổi.
4. Mô tả thay đổi hành vi, kết quả đã chạy và phần còn thiếu trong PR. Các job CI nằm trong `.github/workflows/ci.yml`. Khi chuyển mã từ Fitsy, ghi nguồn theo [UPSTREAM.md](UPSTREAM.md).

Ghi lại nguồn, phiên bản và phạm vi sử dụng của dữ liệu thử trong [sổ dữ liệu](docs/research/DATASET_VERSION.md). Giữ ảnh người dùng, khóa riêng và checkpoint ngoài commit.
