# Sổ phiên bản dữ liệu và trọng số

Dùng sổ này để một thành viên khác có thể tái lập phép đo. Các tên dưới đây lấy từ gói Foundation và là đề xuất thực nghiệm. Nhóm cần xác nhận tệp, nguồn và quyền sử dụng trước khi ghi nhận một phiên bản đã sẵn sàng.

| Bộ dữ liệu đề xuất | Mục đích | Bằng chứng cần bổ sung |
|---|---|---|
| Catalog ảnh quần áo sạch | Baseline truy xuất ảnh và lọc trùng | Nguồn ảnh, phạm vi sử dụng, số ảnh, nhóm sản phẩm để chia tập |
| Cặp ảnh suy giảm tổng hợp | Đo khả năng phục hồi màu và họa tiết | Phiên bản ảnh gốc, công thức suy giảm, seed và tập giữ lại |
| Ảnh đánh giá ánh sáng bên ngoài | Kiểm tra khả năng tổng quát hóa | Tên bộ dữ liệu cụ thể, nguồn gốc, điều kiện sử dụng và cách tính chỉ số |

Mỗi lần phát hành bộ dữ liệu, ghi mã phiên bản, ngày, người phụ trách, URI nội bộ, SHA-256 của manifest, số mẫu mỗi split và commit của script chuẩn bị. Với trọng số, thêm phiên bản tập huấn luyện và kết quả trên tập đánh giá. Tránh đưa URL có chữ ký hay thông tin nhận dạng cá nhân vào sổ.
