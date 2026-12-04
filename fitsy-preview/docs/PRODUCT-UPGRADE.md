# Nâng cấp Fitsy

Bản nâng cấp dưới đây dựa trên Fitsy tại `5b41670`. Đội vận hành quản lý nơi triển khai và các tài khoản cửa hàng ứng dụng. Các mô-đun có thể tích hợp theo từng gói.

| Thành phần sản phẩm | Phần bổ sung |
| --- | --- |
| Giao diện KOC/social, đối tượng xem bình chọn, vị trí gần đúng và gợi ý theo thời tiết | Phân tích ánh sáng camera, mã hóa ảnh đầu vào AI, thống kê tủ đồ đóng gói độc lập |
| Định danh `vn.fitsy.app`, project/owner EAS hiện hữu, OAuth `fitsy://auth-callback`, lockfile mobile, cấu hình host | Kiểm thử, biên nhận AI chống trừ credit lặp với client có khóa yêu cầu, lựa chọn lưu ảnh riêng tư, CI và quy trình đóng gói store |
| Migration product 001 đến 015 đã triển khai | 016 cho biên nhận AI và 017 cho quyền truy cập và chỉ mục |

Các gói có API và contract test trong `src/plugins/camera-exposure`, `server/plugins/reference-image-encoder` và `mobile/src/plugins/wardrobe-insights`. Web, backend và mobile gọi mã nguồn tương ứng. Mobile/Web cũ vẫn gọi được API tạo ảnh khi thiếu header. Backend tạo khóa một lần và trả lại `Idempotency-Key`. Để retry an toàn ngay cả khi mất kết nối trước khi nhận phản hồi, client mới gửi lại khóa ban đầu.

## Kiểm tra từ bản clone sạch

~~~sh
npm ci
npm --prefix mobile ci
npm test
npm run build
npm run smoke
npm --prefix mobile run check
~~~

Bốn check bắt buộc là `web-api`, `mobile`, `container` và `research-plan`. Trong CI, web/API còn có smoke bằng Chromium, mobile xuất iOS và Android, container khởi động với mock cô lập và research dry-run không gọi AI trả phí. Ruleset cho repo đội yêu cầu một người khác duyệt trước khi merge.

### Bảo vệ main trong bản clone tại máy

Lệnh dưới chạy ngoại tuyến từ thư mục gốc repo. Trình cài đặt bản cập nhật tự chạy hai lệnh này.

~~~powershell
npm run protect:main
npm run protect:main -- --status
~~~

Hook ở thư mục Git riêng của bản clone, hoạt động ngay cả khi đổi nhánh. Hook chặn commit hoặc cập nhật trực tiếp lên main và chặn push hay xóa main qua Git. Đồng bộ main được phép bằng fast-forward đến origin/main đã fetch. Các hook đang có do người dùng quản lý sẽ được báo để tích hợp thủ công.

### Bảo vệ main trên GitHub

Sau khi tự push nhánh và có tên các check ở CI, quản trị viên import tệp `.github/rulesets/main.json` ở GitHub → Settings → Rules → Rulesets và chọn **Active**. Kiểm tra một PR mới có bốn check bắt buộc và một lượt duyệt. Bảo vệ cục bộ chỉ có hiệu lực trên bản clone đã cài hook. Bên ngoài máy cần ruleset phía GitHub.

## Sandbox trước khi tự push

Sau khi cài dependency, chạy `npm run verify:push` ngay trên nhánh cần gửi. Lệnh thử merge với cả main của máy và origin/main đã lưu tại máy, phát hiện hai migration dùng chung số, sửa migration cũ và lệch khai báo dependency với lockfile. Tiếp đó lệnh chạy test, build, smoke test và kiểm mobile. Hook pre-push tự kiểm tra phiên bản của từng commit đầu nhánh sắp gửi. Với nhánh product, hook chạy lại cả bộ kiểm thử trước khi truyền mã. Hãy checkout đúng nhánh và commit phần việc cần gửi để nội dung được kiểm trùng với commit. Phép so sánh dựa trên các ref đang có ở máy. Khi bạn chủ động fetch bản mới, lần kiểm tra sau sử dụng mốc mới đó.

## Database của host đang chạy

1. Xác nhận DB staging đã có 001 đến 015 của **Fitsy**, bao gồm `social_polls.audience`. Giữ bản sao lưu theo quy trình của đội.
2. Qua công cụ quản lý migration **đang dùng ở host**, áp dụng đúng thứ tự `supabase/migrations/016_generation_requests.sql` rồi `017_private_backend_permissions.sql`. Kiểm tra trước trên staging. Nếu host đã chạy migration từ nhánh khác, đối chiếu nội dung và lịch sử của DB đó trước.
3. Nạp `DATABASE_URL` của môi trường cần kiểm tra, chạy `npm run build` và `npm run db:verify`. Bước này đọc schema và quyền. `npm run db:migrate` chỉ dành cho DB mới hoặc DB đã theo sổ migration của repo. Lệnh sẽ dừng khi gặp một DB Fitsy hiện hữu có lịch sử quản lý riêng.
4. CD mặc định chờ `DEPLOY_ENABLED=true`. Để chuyển quyền kích hoạt deploy sang GitHub, chủ host cấu hình hook đúng service, `PRODUCTION_URL` và bảo đảm Render không tự deploy song song trước khi CI xanh. Workflow kiểm tra đúng commit hiện hành, schema, revision và readiness của service. Chỉ chủ host thay đổi cấu hình triển khai thực tế.

## Môi trường chạy

| Nơi đặt | Cấu hình |
| --- | --- |
| Backend production | Dùng `.env.production.example`. Cần `APP_BASE_URL`, `PERSISTENCE_BACKEND=postgres`, `DATABASE_URL`, `AUTH_BACKEND=supabase`, `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` và `SUPABASE_SECRET_KEY` cho xóa tài khoản. Tên khóa server cũ là `SUPABASE_SERVICE_ROLE_KEY`. Khi dùng CA riêng, đặt `DATABASE_CA_CERT_BASE64`. |
| Kho ảnh riêng tư | Giữ `IMAGE_STORAGE=r2` với `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` và prefix đang dùng của host. Tùy chọn Supabase Storage dùng `IMAGE_STORAGE=supabase`, bucket riêng `SUPABASE_STORAGE_BUCKET`, `SUPABASE_STORAGE_PREFIX` và khóa server. Đổi backend lưu trữ cần kế hoạch chuyển ảnh cũ. |
| AI, Google và tùy chọn | Chọn provider và model đang vận hành. Với OpenRouter, đặt `IMAGE_PROVIDER=openrouter`, `OPENROUTER_API_KEY`, `OPENROUTER_IMAGE_MODEL`. Live Preview dùng `DECART_API_KEY`. Google OAuth dùng `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` và callback mobile `fitsy://auth-callback`. Các tùy chọn, hạn mức và khóa thanh toán có trong `.env.example`. |
| Mobile/EAS và GitHub Variables | `EXPO_PROJECT_ID`, `EXPO_ACCOUNT_OWNER` phải trùng project Fitsy trong `mobile/app.json`. Cấu hình `EXPO_PUBLIC_API_URL`, tùy chọn `EXPO_PUBLIC_WEB_URL`, `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `EXPO_PUBLIC_BILLING_MODE=store` từ `mobile/.env.example`. Chỉ những giá trị công khai được phép đóng vào app. |
| GitHub và ký bản phát hành | GitHub Secrets chứa `EXPO_TOKEN` cho mobile, `DATABASE_URL` và `RENDER_DEPLOY_HOOK_URL` cho CD. Dùng GitHub Variables `PRODUCTION_URL` và `DEPLOY_ENABLED`. Với EAS Submit iOS, cấu hình thêm `ASC_APP_ID`. Chủ EAS giữ thông tin ký iOS/Android và quyền upload của từng store. |

## Trước khi gửi duyệt

Chạy `node scripts/check-release.mjs` sau khi nạp biến public. Workflow **Mobile release** kiểm CI của đúng commit main. Chọn preview để thử trên thiết bị thật, production để đóng gói AAB/iOS. Submit được bật riêng để upload vào Google Play internal/draft hoặc App Store Connect/TestFlight.

Kiểm thử trên thiết bị thật cả khi cho phép và từ chối camera, ảnh, vị trí gần đúng, kiểm tra đăng nhập lại qua deep link, xóa tài khoản, tạo ảnh và phục hồi sau khi rớt mạng. Chuẩn bị URL hỗ trợ, chính sách quyền riêng tư, trang yêu cầu xóa tài khoản, biểu mẫu dữ liệu, ảnh listing và tài khoản reviewer. Chế độ store hiện hiển thị quyền lợi và gói hiện có. Trước khi mở bán credit/gói số ngay trong app, đội cần tích hợp và thử luồng mua phù hợp cho từng store.

[GitHub Rulesets](https://docs.github.com/en/rest/repos/rules) · [Expo Environment](https://docs.expo.dev/eas/environment-variables/) · [EAS Submit](https://docs.expo.dev/submit/introduction/).

## Đối chiếu các phiên bản trước

Mốc nội dung chung đã nhập là `e5bea3a`. So với bản cá nhân `002500c`, Fitsy `5b41670` có 283 đường dẫn Git giống hệt, 83 đường dẫn cùng tên khác nội dung, 13 chỉ ở Fitsy và 63 chỉ ở bản cá nhân. Phép trộn thử báo ba xung đột văn bản ở README, mobile/package.json và KOC Studio. Bản tích hợp giữ code KOC/social, module vị trí, định danh store và lockfile của Fitsy. Hai migration thêm mới là 016 và 017. Các số 001 đến 015 của product giữ nguyên từng byte.

Hai gói tư liệu Fitsy v2 và hot fix có bốn tệp chung giống nhau. Gói hot fix bổ sung năm tệp tài liệu. Các đề xuất phối đồ theo luật, credit và mạng xã hội trong đó là đầu vào cho roadmap. Các gói này không thêm runtime hay migration vào nhánh đã kiểm thử.
