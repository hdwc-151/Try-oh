# Tài khoản, vai trò và lộ trình sản phẩm Fitsy / Try-oh

## Một tài khoản trên điện thoại và web

Cùng tài khoản Supabase và cùng backend cho cùng một `user.id`. Trình duyệt gửi cookie HttpOnly. App Expo gửi access token trong header `Authorization`. API xác định chủ sở hữu từ phiên đã xác thực. Mở liên kết từ app sang một trình duyệt mới có thể cần đăng nhập lại. Khi dùng Google, web đưa người dùng về màn hình đã mở từ app sau xác thực. Đăng xuất thu hồi phiên trên thiết bị thực hiện. Mỗi tài khoản trên app có bộ nhớ đệm riêng. [Phiên Supabase](https://supabase.com/docs/guides/auth/sessions) · [Phạm vi đăng xuất](https://supabase.com/docs/reference/javascript/auth-signout)

| Thao tác | Dữ liệu đi đâu | Trải nghiệm khi đổi thiết bị |
|---|---|---|
| Lưu lựa chọn trong tủ mẫu | Danh sách món và số phiên bản trong API | Web/app đọc lại đúng lựa chọn. Hai lần sửa cùng phiên bản chỉ có một lần được ghi. |
| Đổi hoặc xóa tên outfit | Trường `saved_outfits.title` theo chủ sở hữu | Lần đọc tiếp theo ở thiết bị kia thấy tên mới. Tên từng lưu trên máy cũ có thể nhập lần đầu khi mở tủ trên máy đó. |
| Tạo ảnh thử và lưu outfit | Metadata gắn với người dùng, ảnh qua API và kho đã cấu hình | Có thể mở đúng bộ đã lưu trên cả hai thiết bị. Chỉnh góc hiển thị riêng trên web vẫn thuộc thiết bị. |
| Kết bạn | Lời mời, quan hệ và phạm vi đọc theo từng chiều | Mặc định bạn mới đọc bài dành cho bạn bè từ lúc chấp nhận. Mỗi bên có thể cho xem thêm 15 ngày bài của mình. Bài công khai và nhóm tiếp tục dùng quyền riêng. |
| Chia sẻ hai ảnh để bình chọn | Hai ID outfit, thời hạn và phiếu khách trong database | Web/app tạo hoặc thu hồi. Khách mở `/p/<mã>`, chọn A/B và có thể góp ý. Ảnh dừng phục vụ khi hết hạn hoặc thu hồi. |
| Đăng outfit và xử lý báo cáo | Bảng tin, ảnh bài đăng, hàng chờ và lịch sử kiểm duyệt | Bài từ Studio app xuất hiện trên web theo quyền xem. Quyết định kiểm duyệt trên app cập nhật cùng hàng chờ và lịch sử trên web. |
| Chọn theme, hoàn tất onboarding, giữ món và so sánh hai bộ khi thử | Trạng thái thiết bị hoặc trạng thái màn hình | Mỗi thiết bị có lựa chọn giao diện riêng. So sánh trong tủ mẫu dùng dịp mặc và nhiệt độ của lượt thử hiện tại. |

Cookie khách ghi nhận một lựa chọn hiện tại trên mỗi trình duyệt cho mỗi bình chọn. Một người có thể dùng nhiều trình duyệt. Khi bật ẩn kết quả, chỉ hiện số phiếu sau khi khách chọn hoặc khi bình chọn hết hạn. Đây là tín hiệu sở thích để chọn trang phục, không phải chỉ số người dùng duy nhất.

**Cách xác nhận trên staging.** Tạo một tài khoản thử, đăng nhập ở hai thiết bị, chọn bốn món trên web rồi mở tủ mẫu trên app. Đổi tên một bộ đã lưu trên app rồi mở lại bộ đó trên web. Dùng tài khoản thứ hai kiểm tra tủ trống và quyền truy cập. Dùng cửa sổ khách mở liên kết hai ảnh, bỏ phiếu, thu hồi trên thiết bị còn lại và tải lại liên kết. Kiểm thử tự động mô phỏng hai phiên độc lập trong SQLite và đối chiếu lưu trữ PostgreSQL qua PGlite.

**Cấu hình.** Backend dùng `AUTH_BACKEND=supabase`, `PERSISTENCE_BACKEND=postgres`, `DATABASE_URL`, `SUPABASE_URL` cùng các key trong `.env.production.example`. Di động dùng `EXPO_PUBLIC_API_URL` và `EXPO_PUBLIC_WEB_URL` trỏ cùng môi trường, `EXPO_PUBLIC_SUPABASE_URL` và publishable key của đúng dự án. Khóa bí mật Supabase và `OPEN_METEO_API_KEY` ở backend. Bản local dùng SQLite và tài khoản local, có dữ liệu độc lập. [Mẫu cấu hình mobile](../mobile/.env.example) · [Phiên Supabase](https://supabase.com/docs/guides/auth/sessions) · [Điều khoản Open-Meteo](https://open-meteo.com/en/terms)

## Từng vai trò nhìn thấy gì

| Vai trò | Web | iOS / Android |
|---|---|---|
| Người dùng | Tủ đồ `/tu-do`, phòng thử `/phong-thu`, bộ đã lưu `/bo-do-cua-toi`, bạn bè, bình chọn và mục KOC đang theo dõi | Tab Tủ đồ mở tủ mẫu. Nút **Gợi ý bộ khác** so sánh hai cách phối. Mục Bình chọn cho chọn hai ảnh và mở hộp chia sẻ của hệ điều hành. |
| KOC/KOL | `/koc` có người theo dõi, bài đăng trong bảng tin, trình soạn bài và bình chọn | Hồ sơ → **Studio KOC/KOL**. Đăng từ 1 đến 3 ảnh kèm chú thích, chọn người xem, tạo bình chọn hoặc xem danh sách theo dõi. |
| Kiểm duyệt | `/admin` có hàng chờ báo cáo và công cụ xử lý theo quyền | Hồ sơ → **Không gian quản trị**. Xem lý do, đánh dấu đã xử lý, bỏ qua hoặc xác nhận ẩn bài của tài khoản bị báo cáo. |
| Quản trị viên | `/admin` có người dùng, quyền, báo cáo và lịch sử thao tác | Hồ sơ → **Không gian quản trị**. Có tổng quan tài khoản, hàng chờ báo cáo và tab Studio. Phân quyền, gói, credit và lịch sử thao tác nằm trên web. |

Bộ kiểm thử trình duyệt trong CI mở màn hình người dùng, khách, KOC, kiểm duyệt và quản trị với các tài khoản riêng. Bài đăng từ phiên bearer được kiểm tra trên Studio web. Báo cáo do phiên cookie gửi đi được xử lý bằng phiên bearer của kiểm duyệt viên. Ảnh chụp nằm trong artifact `tryoh-web-api` của lần chạy. Export iOS/Android kiểm tra khả năng đóng gói JavaScript. Phép thử đăng nhập Supabase trên staging, camera và bản ký trên máy thật là bước nghiệm thu phát hành.

## 17 nguồn và quyết định áp dụng

Phạm vi đối chiếu gồm README của cả 17 kho và các điểm vào tiêu biểu trong tài liệu, mã nguồn hoặc ví dụ. Các quyết định dưới đây dựa trên chức năng và hạ tầng hiện có của Try-oh.

| Kho nguồn | Ý tưởng phù hợp | Quyết định cho Fitsy |
|---|---|---|
| [System Design Primer](https://github.com/donnemartin/system-design-primer) | Chọn mức nhất quán và tuổi thọ cache theo loại dữ liệu | Đã dùng revision để lưu tủ và cache 30 phút cho dự báo. Đo p95 truy vấn trước khi thêm cache khác. |
| [Manim](https://github.com/3b1b/manim/blob/master/manimlib/scene/scene.py) | Dùng tham số để dựng lại hai trạng thái có thể đối chiếu | Hai bộ A và B được chấm với cùng dịp mặc và nhiệt độ. Web và app dùng chung hàm tính chênh lệch điểm. |
| [OpenAI Codex](https://github.com/openai/codex) | Hướng dẫn theo dự án, kiểm tra đầu ra của thay đổi | Gắn mỗi thay đổi quy tắc với một cặp ví dụ và chạy trên CI. |
| [LeetCodeAnimation](https://github.com/MisterBooo/LeetCodeAnimation/blob/master/docs/leetcode-animation-index.md) | Cho xem từng trạng thái trung gian | Khi yêu cầu gợi ý khác, người mặc thấy tên món của hai bộ, điểm theo tiêu chí và nút dùng lại bộ A. |
| [Semantic UI](https://github.com/semantic-org/semantic-ui) | Thành phần giao diện mang ý nghĩa rõ ràng | Đã dùng checkbox cho đồng ý chia sẻ, trạng thái nút cho A/B, phần chi tiết điểm có thể mở. |
| [Flutter](https://github.com/flutter/flutter) | Một ngôn ngữ giao diện nhất quán trên nền tảng khác nhau | Dùng cùng từ vựng cho hành động trên React web và Expo, kiểm tra lại kích thước chạm trên máy thật. |
| [scrcpy](https://github.com/Genymobile/scrcpy/blob/master/doc/recording.md) | Ghi lại thao tác trực tiếp trên Android | Đề xuất ghi một lượt mở app, đổi tên outfit và đối chiếu trên web trong hồ sơ phát hành. |
| [Expo](https://github.com/expo/expo) | Tách export JavaScript và build native | CI export iOS và Android. TestFlight và bản Android internal cần thêm ký và kiểm tra trên thiết bị. |
| [Public APIs](https://github.com/public-apis/public-apis) | Kiểm tra cách xác thực và điều kiện của từng nhà cung cấp | Open-Meteo dùng adapter ở server, timeout, kiểm dữ liệu và cho tự nhập nhiệt độ khi vắng dự báo. Dùng endpoint thương mại với key tương ứng. |
| [Awesome Selfhosted](https://github.com/awesome-selfhosted/awesome-selfhosted) | Xét chi phí vận hành và sao lưu từng dịch vụ | Giữ Docker + SQLite cho demo. Đo thời gian khôi phục database và ảnh trên staging. |
| [Linux](https://github.com/torvalds/linux/blob/master/Documentation/process/4.Coding.rst) | Chia phần thay đổi dễ đọc, kiểm được từng bước | Giữ domain tính điểm bằng hàm thuần. Migrations cộng thêm để đọc được tài khoản cũ. |
| [MarkItDown](https://github.com/microsoft/markitdown) | Chuẩn hoá tài liệu thành đầu vào có cấu trúc văn bản | Đề xuất nhập thử catalog KOC từ file có phép sử dụng, cho người duyệt bản xem trước trước khi công bố. |
| [mall](https://github.com/macrozheng/mall) | Tách chức năng khách hàng và vận hành | Màn hình theo vai trò có tác vụ riêng. Studio và kiểm duyệt trên app gọi cùng API với web để dùng chung quyền và dữ liệu. |
| [Elasticsearch](https://github.com/elastic/elasticsearch) | Tìm kiếm và xếp hạng tập tài liệu | Xây bộ truy vấn tiếng Việt có đáp án. Đo Recall@5, p95 và chi phí trên PostgreSQL trước khi thử chỉ mục chuyên dụng. |
| [Awesome Data Science](https://github.com/academic/awesome-datascience) | Các công cụ cho đánh giá và thử nghiệm tái lập | Đề xuất cố định tập bộ đồ theo dịp mặc và thời tiết, tách người dùng khi chia tập đánh giá. |
| [Ponytail](https://github.com/DietrichGebert/ponytail) | Ưu tiên thay đổi đủ nhỏ cho bài toán thực tế | Dùng một bộ máy quy tắc và một API cho hai client. Thêm dịch vụ xếp hạng khi đã có số đo cho thấy cần. |
| [GitHub gitignore](https://github.com/github/gitignore) | Phân biệt cấu hình chia sẻ và dữ liệu do máy sinh | Giữ env mẫu, loại env thật, DB, ảnh cá nhân, cache và bản build ở cả hai client. |

## Ba thử nghiệm sản phẩm tiếp theo

| Ưu tiên | Người dùng sẽ làm gì | Cách quyết định có phát triển tiếp |
|---|---|---|
| 1 · So sánh hai bộ có giải thích | Tính năng đã có trong tủ mẫu. Giữ quần, yêu cầu gợi ý khác và xem phần chênh lệch điểm trước khi tạo ảnh AI tốn credit. | Đo tỉ lệ lưu bộ trên mỗi lượt gợi ý, số lần gọi AI trên mỗi bộ đã lưu và thời gian đến lần lưu đầu. |
| 2 · KOC nhận phản hồi có ngữ cảnh | KOC so hai cách phối cho cùng dịp, nhận góp ý như “Nên đổi giày” hoặc “Xin link món đồ”. | Tách theo dịp mặc và số phiếu. Đo tỉ lệ hoàn tất và mở link sản phẩm trên thử nghiệm có đồng ý. Giai đoạn này chưa suy ra doanh thu từ phiếu. |
| 3 · Tìm món còn thiếu trong tủ | Người dùng nhập “áo nhẹ đi học trời nóng” và lọc theo tủ hoặc catalog đã được duyệt. | Gán nhãn truy vấn tiếng Việt trước, dùng cùng bộ truy vấn để so baseline với phương án tìm kiếm mới. |

Thử nghiệm đầu tiên có sẵn giao diện để đo. Tỉ lệ lưu, chất lượng xếp hạng và chi phí cần số liệu từ các lượt sử dụng thực tế.
