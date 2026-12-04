# Tích hợp giao diện và dữ liệu Fitsy

Bản tích hợp dựa trên Fitsy tại commit ac55087. Trang giới thiệu vẫn mở từ ứng dụng React hiện có. Sàn diễn, luồng đăng nhập, phòng thử đồ và điều hướng các vai trò dùng các màn hình của Fitsy.

## Các gói phát triển

| Gói | Nội dung |
| --- | --- |
| Phối đồ và tài khoản | Bộ chấm điểm phối, tủ đồ mẫu trên iOS và Android, sửa tên bộ đồ dùng chung với web |
| Trang giới thiệu | Bảng phối kéo thả, chế độ sáng và tối, kiểm tra kích thước và bộ chọn ngôn ngữ ở cuối trang |
| Nhập ảnh | Chọn nhiều tệp, kéo thả hoặc dán ảnh vào cửa sổ thêm món đồ trên web |

Mỗi ZIP cung cấp một bản vá Git. Áp dụng gói Phối đồ và tài khoản trước gói Trang giới thiệu vì bảng phối dùng cùng bộ chấm điểm. Gói Nhập ảnh dùng trực tiếp trên commit nền. Kiểm tra bằng `git apply --check` trước khi áp dụng vào nhánh đang phát triển.

## Từ tài liệu đến sản phẩm

| Tài liệu | Kết quả đối chiếu |
| --- | --- |
| fitsy_v1.html, Fitsy_v2.zip, fitsy_v3.html | Dùng nguyên tắc chọn món, giữ món, gợi ý và so sánh. Phối mẫu chạy theo luật, còn tạo ảnh đi qua luồng hiện có. |
| Khác phục và làm rõ tiến trình _ hướng phát triển app-web.html, Fitsy hot fix.zip | Ưu tiên các bước bắt đầu với tủ mẫu, bình chọn và giảm thao tác nhập ảnh. Main đã có bình chọn và lịch sử ảnh. |
| Fitsy_Landing_V2_Offline_Test.zip | Dùng làm mẫu tương tác cho bảng phối, chọn màu giao diện và đổi ngôn ngữ. Bản dự thảo HTML được giữ ngoài cây mã. |
| Fitsy_Creative_Engine_And_MultiUpload_Pack.zip | Áp dụng ba cách cân bằng độ hài hòa và độ mới. Web và app cho chọn tối đa 5 ảnh mỗi lượt, tối đa 10 MB mỗi ảnh, rồi xem lại từng ảnh. |
| Fitsy_Docker_Offline_Windows.zip, Fitsy_Cap_nhat_va_plugin.zip | Hai gói chứa cùng bản Git Docker. Phép merge thử báo xung đột ở cấu hình container, file loại trừ và màn hình mobile. Nhánh dùng cấu hình phát hành hiện tại. |
| Fitsy_Repo_Foundation_Governance_And_SQL.zip | Giữ thứ tự migration của repo. Tủ mẫu và tên bộ đồ dùng bảng và cột đã có trong migration 022 và 025. |

## Thiết kế tương tác và ngôn ngữ

Trang giới thiệu dùng Inter cho tiếng Việt và tiếng Anh, cùng phông hệ thống hỗ trợ tiếng Trung phồn thể. Người dùng có thể thao tác bằng bàn phím hoặc chạm. Nếu đã bật giảm chuyển động trong hệ điều hành, sàn diễn dừng tự chuyển và thẻ tính năng chuyển trực tiếp. App dùng vùng an toàn của màn hình, cỡ chữ hệ thống và điều chỉnh bố cục khi màn hình hẹp.

Nếu cần xem theo vai trò, người dùng thường vào Phòng thử đồ và Tủ đồ. Quản trị viên dùng màn hình Quản trị trên web tại /admin. Tài khoản sáng tạo dùng KOC Studio trên web tại /koc. App có hồ sơ người sáng tạo, bảng tin và theo dõi. Bộ chọn ngôn ngữ ở cuối trang giới thiệu áp dụng cho trang công khai, kể cả thẻ tính năng, tên các bộ phối và nút thao tác.

Tham chiếu [hướng dẫn thiết kế UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill), [mẫu điều khiển Android](https://github.com/wasabeef/awesome-android-ui), [mẫu danh sách và nhập liệu iOS](https://github.com/cjwirth/awesome-ios-ui), [kích thước cửa sổ trong React Native](https://reactnative.dev/docs/usewindowdimensions) và [vùng an toàn trong Expo](https://docs.expo.dev/versions/v58.0.0/sdk/safe-area-context/).

## Dữ liệu giữa web và app

Web và app đọc cùng máy chủ Fitsy khi cả hai dùng chung môi trường. Tủ mẫu dùng định danh người dùng và số phiên bản để phát hiện cập nhật song song. Tên cũ trên thiết bị chỉ được nhập nếu tên trên máy chủ còn trống ở mức cơ sở dữ liệu. Tên đã được người dùng chủ động xóa vẫn được giữ trống. Web tải lại danh sách bộ đồ khi quay lại trang. App tải lại khi vào màn hình hoặc trở về từ nền. Ảnh chờ được khôi phục theo tài khoản trên thiết bị đã nhập trong tối đa 24 giờ. Sau khi lưu món đồ, thiết bị khác đọc kết quả từ tủ chung.

Phép thử HTTP dùng hai phiên đăng nhập và cùng một tài khoản, rồi kiểm tra thêm tài khoản thứ hai. Phép thử kiểm tra ghi tủ mẫu theo hai chiều, từ chối ghi phiên bản cũ và giữ tên bộ đồ ở đúng tài khoản. Bản phối thử, ảnh chờ và ngôn ngữ landing là trạng thái cục bộ. Kiểm tra thiết bị thật và môi trường phát hành được thực hiện riêng với các tài khoản thử nghiệm của dự án.

## Hướng thử nghiệm tiếp theo

Dùng tủ mẫu làm bước khởi động cho tủ thật. Khi người dùng xác nhận ảnh của một món mình có, đưa món đã xác nhận vào vị trí tương ứng trong bộ phối để họ tiếp tục từ bộ đang thử. Có thể đo tỷ lệ hoàn tất bộ đầu tiên và thời gian từ nhập ảnh đến lưu bộ.
