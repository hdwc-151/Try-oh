# Đóng góp vào Try-oh

Repo tích hợp cá nhân là `hdwc-151/Try-oh`. Công việc về giao diện web nằm ở `src/`, API ở `server/`, ứng dụng Expo ở `mobile/` và migration ở `supabase/migrations/`. Ghi rõ phạm vi mỗi phần trong commit tiếng Việt và liên kết kết quả CI trong pull request.

## Kiểm tra thay đổi

1. Tạo nhánh tính năng từ đúng mốc sản phẩm. Kiểm tra diff và lockfile trước khi chạy thử.
2. Với web/API, dùng phiên bản Node của CI, chạy `npm ci`, `npm test` và `npm run build`. Với mobile, cài dependency từ lockfile trong `mobile/` rồi chạy `npm run mobile:check`.
3. Khi thêm migration, lấy số kế tiếp tại thời điểm tích hợp và chạy thử trên DB có dữ liệu cũ. Try-oh hiện có 001–016 và 022–025. Fitsy ở 0bd127e có 001–021 và đánh số khác. Đối chiếu nội dung từng migration theo [hướng dẫn database](docs/DATABASE.md) trước khi chuyển thay đổi.
4. Mô tả thay đổi hành vi, kết quả đã chạy và phần còn thiếu trong PR. Các job CI nằm trong `.github/workflows/ci.yml`. Khi chuyển mã từ Fitsy, ghi nguồn theo [UPSTREAM.md](UPSTREAM.md).

Ghi lại nguồn, phiên bản và phạm vi sử dụng của dữ liệu thử trong [sổ dữ liệu](docs/research/DATASET_VERSION.md). Giữ ảnh người dùng, khóa riêng và checkpoint ngoài commit.

## Nhánh phát triển và bảo vệ main

Tạo `feat/<chuc-nang>` cho chức năng mới, `fix/<van-de>` cho bản sửa và `integrate/<goi>` khi cần chạy thử gói kế thừa. Mỗi nhánh xuất phát từ `main` mới nhất. Chia commit theo thay đổi có thể kiểm tra độc lập, mở PR vào `main` và giữ các commit tiếng Việt khi merge. Quy tắc mở rộng cây nhu cầu mặc nằm trong [hướng dẫn phối đồ](docs/QUY_TAC_PHOI_DO.md).

Repo cung cấp [ruleset cho main](.github/rulesets/main.json). Chủ repo có thể nhập file ở **Settings → Rules → Rulesets → New ruleset → Import a ruleset**. Khi bật, cấu hình chặn xóa nhánh và force-push, yêu cầu pull request cùng bốn job `web-api`, `mobile`, `container` và `research-plan`. Số phê duyệt bắt buộc là 0 để chủ repo cá nhân có thể tự merge sau khi CI qua. [Tài liệu GitHub](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository)
