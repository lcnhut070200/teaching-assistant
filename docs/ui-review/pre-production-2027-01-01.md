# Nghiệm thu local ngày 01/01/2027

Bản kiểm thử từ nhánh `feature/chatbot-ai`. Dữ liệu giả lập trong dự án, SQLite, PostgreSQL 16.14 tạm thời và Chrome qua Playwright.

| Phạm vi | Kết quả |
| --- | --- |
| Django | 230 đạt, 8 bỏ qua do thiếu học liệu riêng hoặc yêu cầu đo hiệu năng local |
| Migration | Không thiếu migration. Đã nâng từ 0030 trên PostgreSQL và từ 0031 trên SQLite lên 0036 với lớp đang hoạt động và lớp đã gỡ. Bản cũ vẫn tạo được đề và bản nháp, mặc định ẩn đáp án. |
| Frontend | TypeScript, quy tắc UI, Vite và Storybook build thành công. Storybook cảnh báo về khả năng suy luận kiểu với TypeScript 7.0.2. |
| Playwright | Bộ giao diện tổng hợp và 11 script trình duyệt trong CI đều đạt sau khi sửa. Các script CI dùng bản dựng Vite, cổng local tạm, thông tin giả và đường dẫn ảnh trong dự án. |
| Bố cục | 11 trang ở 320, 375, 768 và 1920 px đạt 3 lượt liên tiếp sau khi tăng hàng đợi kết nối máy chủ thử nghiệm. Đã sửa navbar bị tăng chiều cao tại 768 px. |
| Thiết bị cảm ứng | Luồng học sinh làm bài, nộp và xem lại ở 375 và 768 px đạt. |
| Giao diện và hỗ trợ truy cập | 80 ví dụ Storybook ở 375 và 1280 px, 6 trường hợp biểu mẫu đạt. axe không báo lỗi tương phản trên 7 màn hình mẫu với 4 giao diện. Trạng thái trang và điều hướng báo giảng đạt ở 390 và 1440 px. |
| Word | 4 lượt tải đạt. Đã kiểm tra cấu trúc Word, mẫu, phụ lục và vị trí chữ ký theo ngắt trang trong tệp. Chưa đối chiếu bản in thực tế bằng Microsoft Word. |
| Đóng gói | Đã sửa kiểm tra Cloud Run để yêu cầu /paper trả 404. Kiểm tra cú pháp shell và 15 ảnh hướng dẫn đạt. |

## Trước khi phát hành

- Bản phát hành dựa trên v1.6.0 gồm 6 migration 0031–0036. Giữ nguyên 7 tệp trong `samples/student-rosters` từ nhánh main.
- Đã chạy 238 kiểm thử với PostgreSQL 16 qua socket riêng trong thư mục dự án. Chạy thêm kiểm tra image Docker Linux AMD64 trong CI theo [quy trình phát hành](../RELEASE-CHECKS.md). Cần bản sao có thể khôi phục trước 0032 vì thao tác lưu trữ lớp và thu hồi liên kết không tự đảo ngược.
- Kiểm tra cấu hình production giả lập không báo lỗi, có hai cảnh báo HSTS W005 và W021. Giữ nguyên phạm vi tên miền hiện tại cho đến khi xác minh HTTPS của tất cả tên miền con và điều kiện preload.
