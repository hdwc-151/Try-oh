# Gói phát triển Xem phụ kiện 3D

Mở index.html và bấm **Dùng liên kết mẫu**. Kéo mô hình hoặc dùng các nút mũi tên để đổi góc. Đường dẫn mẫu kết thúc bằng kinh-tron-anh cho phép kiểm tra chế độ ảnh. Danh mục ở trong gói và sử dụng tên miền mẫu .invalid.

Nếu trình duyệt giới hạn tệp cục bộ, chạy từ thư mục này rồi mở 127.0.0.1:8765 trong trình duyệt.

~~~sh
python -m http.server 8765 --bind 127.0.0.1
~~~

Chạy kiểm thử định danh mẫu và cấu trúc mô hình bằng Node.js.

~~~sh
node --test preview.test.cjs
~~~

Tạo lại GLB từ hình học có sẵn bằng node build-glb.cjs. Tài sản mẫu được tạo cho gói này. Độ rộng 138 mm là thông số của mô hình mẫu.

## Tích hợp đối tác

Dùng catalog.example.json và manifest.schema.json để xác định cách gửi SKU, biến thể, kích thước, poster, GLB, quyền sử dụng và thời hạn. Trong sản phẩm, các đường dẫn tài sản là tham chiếu do Fitsy phát hành sau khi duyệt. Đối chiếu danh mục được phép truy cập, nguồn ảnh và đích sản phẩm. Xác thực tệp, giới hạn dung lượng, kiểm tra kích thước vật lý và phiên bản biến thể trước khi mở.

Bản thử này xoay mẫu 3D bằng hình học cục bộ. Cấp tiếp theo kiểm tra GLB trên web và Android, USDZ với Quick Look trên iOS, và đường lui bằng ảnh. Thử trên cơ thể cần điểm neo, thiết bị phù hợp và quy trình kiểm tra sai lệch. Quần áo mềm cần thêm mẫu theo cỡ và thông số vải. Giữ bảng số đo của nhà bán ở cạnh hình mô phỏng.

- [Đặc tả glTF](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)
- [Apple Quick Look](https://developer.apple.com/augmented-reality/quick-look/)
- [Android Scene Viewer](https://developers.google.com/ar/develop/scene-viewer)
